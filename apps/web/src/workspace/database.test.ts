// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { createDemoArchive, type ArchiveItem } from '@nestmark/core';
import {
  clearLibrary,
  getAllItems,
  updateFolders,
  updateItemFolder,
  importItems,
  countItems,
} from './db';
import { forgetAiSettings, loadAiSettings, saveAiSettings } from './ai';

const demo = createDemoArchive().items;
const makeItem = (i: number): ArchiveItem => ({
  ...demo[0],
  id: String(i),
  source: 'bookmarks',
  text: 'Archive 书签 检索 ' + i,
  url: 'https://x.com/sample/status/' + i,
});
beforeEach(async () => {
  await clearLibrary();
  localStorage.clear();
});
it('an ordinary extension refresh preserves a local folder through the database', async () => {
  const item = makeItem(1);
  delete item.folder;
  await importItems([item]);
  await updateItemFolder(item.id, 'Hand filed');
  await importItems([item]);
  expect((await getAllItems())[0].folder).toBe('Hand filed');
});
it('demo records should be isolated when the first real archive arrives', async () => {
  await importItems(demo);
  await importItems([makeItem(5)]);
  const rows = await getAllItems();
  expect(rows).toHaveLength(1);
});
it('an interrupted import rolls back all writes and restores the samples', async () => {
  await importItems(demo);
  const input = Array.from({ length: 401 }, (_, i) => makeItem(i));
  await expect(
    importItems(input, (processed) => {
      if (processed === 400) throw new Error('pause at batch boundary');
    }),
  ).rejects.toThrow('pause at batch boundary');
  expect(await countItems()).toBe(demo.length);
  expect((await getAllItems()).every((row) => row.source === 'demo')).toBe(true);
});
it('AI key storage is opt-in and can be erased with an empty library', async () => {
  const settings = {
    apiKey: 'dummy-for-test',
    model: 'fixture',
    baseUrl: 'https://provider.invalid/v1',
  };
  saveAiSettings(settings);
  expect(loadAiSettings().apiKey).toBe('');
  saveAiSettings(settings, true);
  await importItems([makeItem(1)]);
  await clearLibrary();
  expect(await countItems()).toBe(0);
  expect(loadAiSettings().apiKey).toBe('dummy-for-test');
  forgetAiSettings();
  expect(loadAiSettings().apiKey).toBe('');
});
it('an identical reimport should not be counted as a content change', async () => {
  await importItems(demo);
  expect((await importItems(demo)).updated).toBe(0);
});
it('a large archive can be queried through the real worker handlers (synthetic DOM, no worker IPC)', async () => {
  const items = Array.from({ length: 5000 }, (_, i) => makeItem(i));
  const input = JSON.stringify(items);
  const { parseArchiveText } = await import('@nestmark/core');
  const archive = parseArchiveText(input).archive;
  await importItems(archive.items);
  const received: any[] = [];
  const scope = {
    postMessage: (msg: any) => received.push(msg),
    onmessage: null as null | ((event: any) => void),
  };
  vi.stubGlobal('self', scope);
  try {
    await import('./search.worker');
    scope.onmessage!({ data: { type: 'rebuild', requestId: 1 } });
    await vi.waitFor(() => expect(received.some((e) => e.type === 'ready')).toBe(true), {
      timeout: 15000,
      interval: 10,
    });
    for (const [i, query] of ['书签', 'archive', 'absentword'].entries()) {
      scope.onmessage!({
        data: {
          type: 'search',
          requestId: i + 2,
          query,
          folder: null,
          source: null,
          mediaOnly: false,
          sort: 'relevance',
          offset: 0,
          limit: 60,
        },
      });
      await vi.waitFor(() => expect(received.at(-1).requestId).toBe(i + 2));
      const response = received.at(-1);
      expect(response.total).toBe(i === 2 ? 0 : items.length);
      expect(response.ids.length).toBe(i === 2 ? 0 : 60);
    }
  } finally {
    vi.unstubAllGlobals();
  }
}, 30000);

it('preserves an explicit Unsorted decision on reimport and skips stale AI changes', async () => {
  const expected = { ...makeItem(7), folder: 'Original' };
  await importItems([expected]);
  await updateItemFolder(expected.id, null);
  await importItems([expected]);
  expect((await getAllItems())[0].folder).toBeUndefined();
  expect(await updateFolders([{ id: expected.id, expected, folder: 'AI' }])).toEqual([]);
});

it('does not mix samples back into a real library', async () => {
  await importItems([makeItem(11)]);
  await expect(importItems(demo)).rejects.toThrow(/empty workspace/);
  expect(await countItems()).toBe(1);
});
