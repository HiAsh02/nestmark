// @vitest-environment happy-dom
import { it, expect, vi } from 'vitest';
import {
  parseArchiveText,
  mergeItems,
  mergeMediaLists,
  toMarkdown,
  createArchive,
  type ArchiveItem,
  type MediaItem,
} from '@nestmark/core';
import { parseTweetArticle } from '../lib/x-parser';
import {
  extractMediaFromGraphql,
  mergeCapturedMedia,
  selectDownloadableMedia,
} from '../lib/x-media';

const base: ArchiveItem = {
  id: '1900000000000000001',
  url: 'https://x.com/demo/status/1900000000000000001',
  text: 'Full archive text',
  author: { name: 'Demo Author', handle: 'demo' },
  capturedAt: '2026-12-23T12:00:00.000Z',
  createdAt: '2025-01-01T12:00:00.000Z',
  media: [],
  source: 'bookmarks',
  folder: 'Reading',
  tags: ['notes'],
};
it('incoming extension data without a folder keeps organization', () => {
  const { folder, tags, ...plain } = base;
  expect(mergeItems([base], [plain]).items[0]).toMatchObject({ folder, tags });
});
it('an old workspace export should not silently undo a later manual filing', () => {
  const older = { ...base, folder: 'Design', capturedAt: '2026-11-01T00:00:00.000Z' };
  expect(mergeItems([base], [older]).items[0].folder).toBe('Reading');
});
it('one valid record is valid NDJSON too', () => {
  expect(parseArchiveText(JSON.stringify(base) + '\n').archive.items).toHaveLength(1);
});
it('distinct large numeric ids with exact status URLs must remain distinct', () => {
  const ids = ['1900000000000000001', '1900000000000000002'];
  const raw =
    '[' +
    ids
      .map((id) => '{"id":' + id + ',"url":"https://x.com/demo/status/' + id + '","text":"post"}')
      .join(',') +
    ']';
  const parsed = parseArchiveText(raw);
  expect(parsed.archive.items.map((i) => i.id).sort()).toEqual(ids);
});
it('a sparse import with only an id and text must not turn the author into unknown', () => {
  const sparse = parseArchiveText(JSON.stringify([{ id: base.id, text: 'updated' }])).archive.items;
  expect(mergeItems([base], sparse).items[0].author).toEqual(base.author);
});
it('a shorter stale copy must not silently replace the complete text', () => {
  const older = { ...base, text: 'Full…', capturedAt: '2026-11-01T00:00:00.000Z' };
  expect(mergeItems([base], [older]).items[0].text).toBe(base.text);
});
it('publication and bookmark dates must not be equated in Markdown', () => {
  expect(toMarkdown(createArchive([base]))).not.toContain('**Saved:** ' + base.createdAt);
});
const quality = (n: number): MediaItem => {
  const url = 'https://video.twimg.com/sample/' + n + '.mp4';
  return {
    type: 'video',
    url,
    downloadUrl: url,
    thumbnailUrl: 'https://pbs.twimg.com/poster.jpg',
    variants: [{ url, bitrate: n, contentType: 'video/mp4' }],
  };
};
it('a poster must not overwrite a full MP4', () => {
  expect(
    mergeMediaLists(
      [quality(2200000)],
      [{ type: 'video', url: 'https://pbs.twimg.com/poster.jpg' }],
    )[0].downloadUrl,
  ).toBe(quality(2200000).url);
});
it('a weaker rendition of the same video should not erase the best copy', () => {
  expect(mergeMediaLists([quality(2200000)], [quality(500000)])[0].downloadUrl).toBe(
    quality(2200000).url,
  );
});
it('a partial GraphQL result should not discard a separate DOM image', () => {
  const dom: MediaItem[] = [{ type: 'image', url: 'https://pbs.twimg.com/media/image.jpg' }];
  expect(mergeCapturedMedia(dom, [quality(2200000)]).map((m) => m.type)).toContain('image');
});
it('a later MP4 in the same payload should upgrade an earlier single poster', () => {
  const wrap = (variants: unknown[]) => ({
    __typename: 'Tweet',
    rest_id: base.id,
    legacy: {
      extended_entities: {
        media: [
          {
            type: 'video',
            media_url_https: 'https://pbs.twimg.com/poster.jpg',
            video_info: { variants },
          },
        ],
      },
    },
  });
  const result = extractMediaFromGraphql([
    wrap([]),
    wrap([{ content_type: 'video/mp4', bitrate: 2200000, url: quality(2200000).url }]),
  ]);
  expect(result[base.id][0].downloadUrl).toBe(quality(2200000).url);
});
it('preserve alt text of inline emoji rendered as an image', () => {
  const el = document.createElement('article');
  el.innerHTML =
    '<a href="/demo/status/42"><time datetime="2025-01-01"></time></a><div data-testid="tweetText">hello<img alt="🌏"></div>';
  expect(parseTweetArticle(el)?.text).toBe('hello🌏');
});

it('skips unsafe numeric ids without an exact X status URL', () => {
  const result = parseArchiveText(
    '[{"id":1900000000000000001,"url":"https://example.com/a/status/12","text":"post"}]',
  );
  expect(result.archive.items).toEqual([]);
  expect(result.warnings).toHaveLength(1);
});
it('only scans the primary column', async () => {
  const { parseTweetsFromDocument } = await import('../lib/x-parser');
  const row = (id: number) =>
    `<article data-testid="tweet"><a href="/a/status/${id}"><time></time></a><div data-testid="tweetText">post</div></article>`;
  document.body.innerHTML = row(1) + `<main data-testid="primaryColumn">${row(2)}</main>`;
  expect(parseTweetsFromDocument(document).map((item) => item.id)).toEqual(['2']);
});

it('keeps full text after a truncated rescan and ignores a capture-only time change', () => {
  const newer = { ...base, capturedAt: '2026-12-25T00:00:00.000Z' };
  expect(mergeItems([base], [newer]).updated).toBe(0);
  expect(mergeItems([base], [{ ...newer, text: 'Full…' }]).items[0].text).toBe(base.text);
});

it('only uses direct HTTPS media links on the matching CDN for extension downloads', () => {
  expect(
    selectDownloadableMedia(
      [
        { type: 'image', url: 'https://example.com/a.png' },
        { type: 'image', url: 'http://pbs.twimg.com/image.jpg' },
        {
          type: 'video',
          url: 'https://pbs.twimg.com/poster.jpg',
          downloadUrl: 'https://pbs.twimg.com/poster.jpg',
        },
      ],
      ['image', 'video'],
    ),
  ).toEqual([]);
});

vi.mock('wxt/utils/define-content-script', () => ({ defineContentScript: (obj: unknown) => obj }));
it('only listens on relevant X pages and upgrades a poster on a later response of the same size', async () => {
  const mp4 = quality(2200000).url;
  let hasVideo = false;
  const fetchMock = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          __typename: 'Tweet',
          rest_id: '12345',
          legacy: {
            extended_entities: {
              media: [
                {
                  type: 'video',
                  media_url_https: 'https://pbs.twimg.com/poster.jpg',
                  video_info: {
                    variants: hasVideo
                      ? [{ content_type: 'video/mp4', bitrate: 2200000, url: mp4 }]
                      : [],
                  },
                },
              ],
            },
          },
        }),
      ),
  );
  const original = window.fetch;
  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  const post = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
  try {
    window.fetch = fetchMock;
    const hook = await import('../entrypoints/x-hook.content');
    (hook.default as unknown as { main: () => void }).main();
    const url = 'https://x.com/i/api/graphql/fixture/Bookmarks';
    (window as any).happyDOM.setURL('https://x.com/home');
    await window.fetch(url);
    expect(post).not.toHaveBeenCalled();
    history.pushState({}, '', '/i/history/likes');
    await window.fetch(url);
    expect(post).not.toHaveBeenCalled();
    history.pushState({}, '', '/i/bookmarks');
    await window.fetch(url);
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    history.pushState({}, '', '/i/history');
    hasVideo = true;
    await window.fetch(url);
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(post.mock.calls[1][0]).toMatchObject({ media: { '12345': [{ downloadUrl: mp4 }] } });
  } finally {
    window.fetch = original;
    XMLHttpRequest.prototype.open = open;
    XMLHttpRequest.prototype.send = send;
    post.mockRestore();
  }
});
