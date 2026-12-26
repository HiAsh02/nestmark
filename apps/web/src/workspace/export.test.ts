// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { createDemoArchive, parseArchiveText } from '@nestmark/core';
import Workspace from './Workspace';
import { importItems, clearLibrary, getAllItems } from './db';
import { downloadText } from './format';
import type { SearchQuery } from './search-types';

vi.mock('./format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./format')>()),
  downloadText: vi.fn(),
}));

vi.mock('./search-client', () => ({
  SearchClient: class {
    async rebuild() {
      const total = (await getAllItems()).length;
      return {
        stats: {
          total,
          withMedia: 0,
          folders: { Unsorted: total },
          sources: { bookmarks: total },
          authors: 1,
        },
      };
    }
    async search({ query, offset, limit }: SearchQuery) {
      const matches = (await getAllItems()).filter((item) => item.text.includes(query));
      return {
        total: matches.length,
        ids: matches.slice(offset, offset + limit).map((item) => item.id),
        tookMs: 1,
      };
    }
    dispose() {}
  },
}));

it('exports the filtered set beyond page one, requires an explicit all-library choice and refreshes on external clear', async () => {
  const base = createDemoArchive().items[0]!;
  const rows = Array.from({ length: 68 }, (_, i) => ({
    ...base,
    id: String(i),
    text: i < 65 ? '书签' : 'private',
    source: 'bookmarks' as const,
  }));
  await importItems(rows);
  const mount = document.body.appendChild(document.createElement('div'));
  const root = createRoot(mount);
  const button = (text: string) =>
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.startsWith(text))!;
  const tick = (ms = 25) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  const click = async (label: string) => {
    await act(async () => button(label).click());
    await tick();
  };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(async () => root.render(createElement(Workspace, { onNavigateHome: () => {} })));
    await tick();
    await tick();
    const input = document.querySelector<HTMLInputElement>('[aria-label="Search bookmarks"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        '书签',
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(button('Export').disabled).toBe(true);
    await tick(210);
    await tick();
    await click('Export');
    const scope = () => document.querySelector<HTMLSelectElement>('.ws-export-scope select')!;
    expect(scope().value).toBe('results');
    expect(scope().textContent).toContain('Current results (65)');
    await click('JSON archive');
    const filtered = parseArchiveText(vi.mocked(downloadText).mock.calls[0][1]).archive.items;
    expect(filtered).toHaveLength(65);
    expect(filtered.every((item) => item.text === '书签')).toBe(true);
    await click('Export');
    await act(async () => {
      scope().value = 'all';
      scope().dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click('JSON archive');
    expect(parseArchiveText(vi.mocked(downloadText).mock.calls[1][1]).archive.items).toHaveLength(
      68,
    );
    await clearLibrary();
    await act(async () =>
      window.dispatchEvent(new StorageEvent('storage', { key: 'nestmark.library.revision' })),
    );
    await tick();
    expect(button('Export').disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    mount.remove();
    vi.unstubAllGlobals();
  }
});
