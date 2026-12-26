// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { createDemoArchive } from '@nestmark/core';
import { readFileSync } from 'node:fs';
import {
  getAllItems,
  getItem,
  upsertItems,
  putCachedMedia,
  getCachedMedia,
  clearItems,
} from '../lib/db';
import * as workspace from '../../web/src/workspace/db';
import { allowedImage } from '../../web/src/workspace/reading';

vi.mock('../../web/src/workspace/environment', () => ({ embedded: true }));

it('opens the bundled workspace from either extension page', () => {
  for (const page of ['media', 'popup']) {
    const html = readFileSync('apps/extension/entrypoints/' + page + '/index.html', 'utf8');
    const body = html.split('<body>')[1].split('<script')[0];
    const doc = new DOMParser().parseFromString(body, 'text/html');
    expect(doc.querySelector('a#openWorkspace[target="_blank"]')?.getAttribute('href')).toBe(
      '/workspace.html',
    );
  }
});
it('uses the existing archive in both directions and clears media alongside a removed row', async () => {
  await clearItems();
  const original = { ...createDemoArchive().items[0], id: '913', source: 'bookmarks' as const };
  await upsertItems([original]);
  expect(await workspace.countItems()).toBe(1);
  expect(await workspace.getItems([original.id])).toEqual([original]);
  await workspace.updateItemFolder(original.id, 'Keep');
  await upsertItems([{ ...original, text: 'New text' }]);
  expect((await getItem(original.id))?.folder).toBe('Keep');
  expect(await workspace.getAllItems()).toEqual(await getAllItems());
  await workspace.importItems([{ ...original, id: '915' }]);
  expect(await getAllItems()).toHaveLength(2);
  await putCachedMedia({
    tweetId: original.id,
    media: [],
    source: 'graphql',
    capturedAt: original.capturedAt,
  });
  await workspace.deleteItem(original.id);
  expect(await getItem(original.id)).toBeUndefined();
  expect(await getCachedMedia(original.id)).toBeUndefined();
  await expect(workspace.clearLibrary()).rejects.toThrow();
  expect(await getAllItems()).toHaveLength(1);
});
it('loads only X CDN images by default in the packaged workspace', () => {
  expect(allowedImage('https://pbs.twimg.com/media/image.jpg')).toBe(true);
  expect(allowedImage('https://pbs.twimg.com.example.org/media/image.jpg')).toBe(false);
  expect(allowedImage('http://pbs.twimg.com/media/image.jpg')).toBe(false);
  expect(allowedImage('https://example.com/tracker.png')).toBe(false);
});
