// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, it, expect, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, createElement } from 'react';
import Workspace from './Workspace';
import { importItems, getAllItems, clearLibrary } from './db';
import { createDemoArchive } from '@nestmark/core';

vi.mock('./search-client', () => ({
  SearchClient: class {
    async rebuild() {
      return {
        stats: {
          total: 1,
          withMedia: 0,
          folders: { Unsorted: 1 },
          sources: { demo: 1 },
          authors: 1,
        },
      };
    }
    async search() {
      return { total: 0, ids: [], tookMs: 0 };
    }
    dispose() {}
  },
}));
afterEach(async () => {
  await clearLibrary();
  localStorage.clear();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});
it('typing one character must not move keyboard focus to the dialog container', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  await importItems(createDemoArchive().items.slice(0, 1));
  const mount = document.body.appendChild(document.createElement('div'));
  const root = createRoot(mount);
  try {
    await act(async () => root.render(createElement(Workspace, { onNavigateHome: () => {} })));
    await act(async () => document.querySelector<HTMLButtonElement>('.ws-ai-btn')!.click());
    const el = document.querySelector<HTMLInputElement>('input[placeholder="gpt-4o-mini"]')!;
    expect(el).toBeTruthy();
    el.focus();
    expect(document.activeElement === el).toBe(true);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, 'n');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(el.value).toBe('n');
    expect(document.activeElement === el).toBe(true);
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    dialog.focus();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }));
    expect(document.activeElement).toBe(dialog);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(localStorage.getItem('nestmark.ai.settings')).toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});

it('previews AI changes without saving a new key or changing the archive until Apply', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const [sample] = createDemoArchive().items;
  const item = { ...sample!, folder: undefined };
  await importItems([item]);
  const provider = vi.fn(
    async (_url: string, _args: RequestInit) =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({ assignments: [{ id: item.id, folder: 'Notes' }] }),
              },
            },
          ],
        }),
      ),
  );
  vi.stubGlobal('fetch', provider);
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const action = () => document.querySelector<HTMLButtonElement>('.modal__foot .ws-btn--primary')!;
  const clickAction = async () => {
    await act(async () => {
      action().click();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  };
  try {
    await act(async () => root.render(createElement(Workspace, { onNavigateHome: () => {} })));
    await act(async () => document.querySelector<HTMLButtonElement>('.ws-ai-btn')!.click());
    const key = document.querySelector<HTMLInputElement>('input[type="password"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        key,
        'fixture-key',
      );
      key.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await clickAction();
    expect(provider).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(provider.mock.calls[0][1].body));
    expect(JSON.parse(body.messages[1].content).existingFolders).toEqual([]);
    expect(localStorage.getItem('nestmark.ai.settings')).not.toContain('fixture-key');
    expect((await getAllItems())[0]?.folder).toBeUndefined();
    expect(action().textContent).toContain('Apply 1');
    await clickAction();
    expect((await getAllItems())[0]?.folder).toBe('Notes');
  } finally {
    await act(async () => root.unmount());
  }
});
