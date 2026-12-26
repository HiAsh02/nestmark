// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, afterAll, expect, it, vi } from 'vitest';
import type { ArchiveItem, MediaItem } from '@nestmark/core';
import { clearItems, getAllItems, getItem, getCachedMedia, getMeta, upsertItems } from '../lib/db';
import { parseTweetArticle } from '../lib/x-parser';
import { isRelevantGraphqlUrl } from '../lib/x-media';
import type { RuntimeMessage } from '../lib/messages';

type Listener = (m: RuntimeMessage, s: { tab: { id: number } }, reply: (r: any) => void) => boolean;
const transport = vi.hoisted(() => ({
  listeners: [] as Listener[],
  downloads: [] as string[],
  openTab: vi.fn(),
  send: async (msg: RuntimeMessage): Promise<any> => {
    const index = msg.type.startsWith('CONTENT_') ? 1 : 0;
    return new Promise((resolve) => transport.listeners[index](msg, { tab: { id: 7 } }, resolve));
  },
}));
vi.mock('wxt/utils/define-background', () => ({ defineBackground: (cb: unknown) => cb }));
vi.mock('wxt/utils/define-content-script', () => ({ defineContentScript: (obj: unknown) => obj }));
vi.mock('wxt/browser', () => ({
  browser: {
    runtime: {
      onMessage: { addListener: (fn: Listener) => transport.listeners.push(fn) },
      onInstalled: { addListener: () => {} },
      sendMessage: transport.send,
    },
    tabs: {
      query: async () => [{ id: 7, url: location.href, active: true }],
      create: transport.openTab,
      sendMessage: async (_id: number, msg: RuntimeMessage) => transport.send(msg),
      onRemoved: { addListener: () => {} },
    },
    downloads: {
      download: ({ url }: { url: string }, done: (v: number) => void) => {
        transport.downloads.push(url);
        done(1);
      },
    },
  },
}));
const send = transport.send;
const poster = 'https://pbs.twimg.com/media/fixture.jpg?format=jpg&name=small';
const html = (id: string, body = 'text') =>
  '<article data-testid="tweet"><a href="/demo/status/' +
  id +
  '"><time datetime="2026-12-20"></time></a><div data-testid="tweetText">' +
  body +
  '</div></article>';
const readStatus = () => send({ type: 'SYNC_STATUS' });
const network = vi.fn(async (..._args: unknown[]) => new Response('denied', { status: 403 }));
const waitUntil = async (fn: () => Promise<boolean>) =>
  vi.waitFor(async () => expect(await fn()).toBe(true), { timeout: 10000, interval: 30 });
beforeAll(async () => {
  vi.stubGlobal('fetch', network);
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {}); // A stationary virtual list at its bottom edge.
  const bg = await import('../entrypoints/background');
  const content = await import('../entrypoints/content');
  (bg.default as unknown as () => void)();
  (content.default as unknown as { main: () => void }).main();
});
beforeEach(async () => {
  await clearItems();
  transport.downloads.length = 0;
  transport.openTab.mockClear();
  network.mockClear();
  (window as any).happyDOM.setURL('https://x.com/i/bookmarks');
  document.body.innerHTML = html('101');
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function start() {
  const reply = await send({ type: 'SYNC_START' });
  expect(reply.ok).toBe(true);
  await waitUntil(async () => Boolean(await getItem('101')));
}
async function finished() {
  await waitUntil(async () =>
    ['complete', 'stopped', 'error'].includes((await readStatus()).status),
  );
}
it('sync saves a rendered post to IndexedDB', async () => {
  await start();
  await finished();
  expect((await readStatus()).status).toBe('complete');
  expect((await getAllItems()).map((i) => i.id)).toEqual(['101']);
}, 12000);

function historyPage(selected = '/i/history') {
  const saved = html('101').replace('</article>', '<button data-testid="removeBookmark"></button></article>');
  return `<main data-testid="primaryColumn">
    <nav><div role="tablist">
      <a role="tab" href="/i/history" aria-selected="${selected === '/i/history'}">书签</a>
      <a role="tab" href="/i/history/likes" aria-selected="${selected !== '/i/history'}">喜欢</a>
    </div></nav>
    ${saved}${saved}${html('404', 'unsaved row')}
  </main>`;
}

it('syncs only marked bookmarks on History without reopening the legacy link', async () => {
  history.pushState({}, '', '/i/history/?source=test#timeline');
  document.body.innerHTML = historyPage();
  await start();
  await finished();
  expect(transport.openTab).not.toHaveBeenCalled();
  expect((await readStatus()).status).toBe('complete');
  expect((await getAllItems()).map((i) => i.id)).toEqual(['101']);
}, 12000);

it('interrupts a History scan when the selected tab changes before the URL updates', async () => {
  history.pushState({}, '', '/i/history');
  document.body.innerHTML = historyPage();
  await start();
  document.body.innerHTML = historyPage('/i/history/likes').replaceAll('101', '202');
  await finished();
  expect((await readStatus()).status).toBe('error');
  expect(await getItem('202')).toBeUndefined();
});

it('rejects an unconfirmed History feed even if its posts have bookmarks', async () => {
  history.pushState({}, '', '/i/history');
  document.body.innerHTML = historyPage().replace(/<nav>.*?<\/nav>/s, '');
  await send({ type: 'SYNC_START' });
  await finished();
  expect((await readStatus()).status).toBe('error');
  expect(await getAllItems()).toEqual([]);
});

it('never starts a scan on the Likes route', async () => {
  history.pushState({}, '', '/i/history/likes');
  document.body.innerHTML = historyPage('/i/history/likes');
  expect(await send({ type: 'SYNC_START' })).toMatchObject({ ok: false, opened: true });
  expect(await getAllItems()).toEqual([]);
});
it('navigating away inside the SPA must not archive a home timeline post', async () => {
  await start();
  history.pushState({}, '', '/home');
  expect(location.pathname).toBe('/home');
  document.body.innerHTML = html('202', 'not bookmarked');
  await finished();
  expect(await getItem('202')).toBeUndefined();
}, 14000);
it('consecutive syncs should include posts above the current virtualized viewport', async () => {
  document.body.innerHTML = html('101', 'old entry near the bottom');
  let position = 7500;
  const emulateTop = () => {
    position = 0;
    document.body.innerHTML = html('303', 'new bookmark at top') + html('101');
  };
  const y = vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => position);
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(emulateTop);

  try {
    await start();
    await finished();
    expect(await getItem('303')).toBeDefined();
  } finally {
    scroll.mockRestore();
    y.mockRestore();
  }
}, 12000);
it('a page of unparseable tweet nodes should not end as complete', async () => {
  document.body.innerHTML = '<article data-testid="tweet">missing status</article>';
  expect((await send({ type: 'SYNC_START' })).ok).toBe(true);
  await finished();
  expect((await readStatus()).status).not.toBe('complete');
}, 12000);
it('delayed text rendered for the same post should replace a partial first read', async () => {
  document.body.innerHTML = html('101', 'partial');
  await start();
  document.body.innerHTML = html('101', 'partial but now complete');
  await finished();
  expect((await getItem('101'))?.text).toBe('partial but now complete');
}, 12000);
it('a stored original image should download without relying on a public lookup', async () => {
  const el = document.createElement('article');
  el.innerHTML =
    '<a href="/demo/status/901"><time datetime="2026-12-20"></time></a><div data-testid="tweetPhoto"><img src="' +
    poster +
    '"></div>';
  await upsertItems([parseTweetArticle(el) as ArchiveItem]);
  const direct = (await getItem('901'))!.media[0].downloadUrl;
  expect(direct).toContain('name=orig');
  const response = await send({ type: 'MEDIA_DOWNLOAD', tweetId: '901', types: ['image'] });
  expect(response.ok).toBe(true);
  expect(network).not.toHaveBeenCalled();
  expect(transport.downloads).toContain(direct);
});
it('the same image downloads when there is a matching cache entry', async () => {
  const media: MediaItem[] = [{ type: 'image', url: poster, downloadUrl: poster }];
  const article = document.createElement('article');
  article.innerHTML = html('902');
  await upsertItems([parseTweetArticle(article) as ArchiveItem]);
  await send({ type: 'MEDIA_CAPTURE', media: { '902': media } });
  const result = await send({ type: 'MEDIA_DOWNLOAD', tweetId: '902', types: ['image'] });
  expect(result.ok).toBe(true);
  expect(transport.downloads).toEqual([poster]);
  expect(network).not.toHaveBeenCalled();
});
it('an unbookmarked post seen in a media event should not become a persistent entry by default', async () => {
  expect(isRelevantGraphqlUrl('https://x.com/i/api/graphql/fixture/SearchTimeline')).toBe(false);
  await send({ type: 'MEDIA_CAPTURE', media: { '903': [{ type: 'image', url: poster }] } });
  expect(await getItem('903')).toBeUndefined();
  expect(await getCachedMedia('903')).toBeUndefined();
});
it('an interrupted run should not replace the last successful sync time', async () => {
  const before = { at: '2026-01-01T00:00:00.000Z', captured: 8, scrolls: 2 };
  const { setMeta } = await import('../lib/db');
  await setMeta('lastSync', before);
  await start();
  history.pushState({}, '', '/home');
  await finished();
  expect((await readStatus()).status).toBe('error');
  expect(await getMeta('lastAttempt')).toMatchObject({ status: 'error', added: 1 });
  expect(await getMeta('lastSync')).toEqual(before);
});
it('an in-flight sync must not report success with a partial library after clearing', async () => {
  await start();
  await clearItems();
  document.body.innerHTML = html('101') + html('102');
  await finished();
  const status = await readStatus();
  const ids = (await getAllItems()).map((i) => i.id);
  expect(status.status).toBe('error');
  expect(ids).toEqual([]);
}, 12000);
it('a cached photo must not mask a known video for the same post', async () => {
  const photo = { type: 'image' as const, url: poster, downloadUrl: poster };
  const video = 'https://video.twimg.com/fixture.mp4';
  const el = document.createElement('article');
  el.innerHTML = html('905');
  const base = parseTweetArticle(el) as ArchiveItem;
  await upsertItems([
    { ...base, media: [photo, { type: 'video', url: video, downloadUrl: video }] },
  ]);
  await send({ type: 'MEDIA_CAPTURE', media: { '905': [photo] } });
  expect((await getItem('905'))?.media.some((m) => m.downloadUrl === video)).toBe(true);
  const result = await send({ type: 'MEDIA_DOWNLOAD', tweetId: '905', types: ['video'] });
  expect(result.ok).toBe(true);
  expect(network).not.toHaveBeenCalled();
  expect(transport.downloads).toContain(video);
});

it('rejects concurrent starts, stale batches and clears during a scan', async () => {
  const replies = await Promise.all([send({ type: 'SYNC_START' }), send({ type: 'SYNC_START' })]);
  expect(replies.filter((r) => r.ok)).toHaveLength(1);
  await waitUntil(async () => Boolean(await getItem('101')));
  expect((await send({ type: 'SYNC_BATCH', items: [], runId: 'stale' })).ok).toBe(false);
  expect((await send({ type: 'CLEAR_LIBRARY' })).ok).toBe(false);
  await send({ type: 'SYNC_STOP' });
  await finished();
  expect((await readStatus()).status).toBe('stopped');
  expect(await getMeta('lastSync')).toBeUndefined();
  expect((await send({ type: 'CLEAR_LIBRARY' })).ok).toBe(true);
  expect(await getAllItems()).toEqual([]);
});

it('falls back only for missing types and reports a partial download when the lookup fails', async () => {
  const el = document.createElement('article');
  el.innerHTML = html('907');
  const item = parseTweetArticle(el) as ArchiveItem;
  await upsertItems([{ ...item, media: [{ type: 'image', url: poster, downloadUrl: poster }] }]);
  const result = await send({ type: 'MEDIA_DOWNLOAD', tweetId: '907', types: ['image', 'video'] });
  expect(result.ok).toBe(true);
  expect(result.warnings).toContain('No video link available');
  expect(network).toHaveBeenCalledTimes(1);
  expect(transport.downloads).toEqual([poster]);
});
