// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import 'fake-indexeddb/auto';
import { it, expect, vi } from 'vitest';
import { getCachedMedia, putCachedMedia, clearItems } from '../lib/db';
const popupState = vi.hoisted(() => ({ status: 'idle', archivedTotal: 0 }));
vi.mock('wxt/browser', () => ({
  browser: {
    storage: { local: { get: async () => ({}) } },
    runtime: { sendMessage: async () => popupState },
  },
}));
it('users should be able to clear a media cache even if no bookmarks exist', async () => {
  const page = readFileSync('apps/extension/entrypoints/popup/index.html', 'utf8');
  document.body.innerHTML = page.split('<body>')[1].split('</body>')[0].split('<script')[0];
  await clearItems();
  await putCachedMedia({
    tweetId: '905',
    capturedAt: '2026-12-23T00:00:00.000Z',
    media: [{ type: 'image', url: 'https://pbs.twimg.com/test.jpg' }],
    source: 'graphql',
  });
  vi.spyOn(window, 'setInterval').mockImplementation(() => 0 as any);
  try {
    await import('../entrypoints/popup/main');
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLInputElement>('#webAppUrl')?.value).toContain('https://'),
    );
    const button = document.querySelector<HTMLButtonElement>('#clearButton')!;
    expect(await getCachedMedia('905')).toBeDefined();
    expect(button.disabled).toBe(false);
  } finally {
    vi.restoreAllMocks();
  }
});
