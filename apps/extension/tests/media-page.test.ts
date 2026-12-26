// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { it, expect, vi } from 'vitest';

vi.mock('wxt/browser', () => ({
  browser: {
    storage: { local: { get: async () => ({}) } },
    runtime: { onMessage: { addListener: vi.fn() } },
  },
}));
vi.mock('../lib/db', () => ({
  getAllItems: async () =>
    ['image', 'video', 'image'].map((type, index) => ({
      id: String(index + 1),
      text: 'Offline test',
      author: { handle: 'local', name: 'Offline' },
      media: [{ type, url: 'https://pbs.twimg.com/media/test.jpg' }],
    })),
}));

it('keeps select-all in sync with the initial library and the current media filter', async () => {
  const html = readFileSync('apps/extension/entrypoints/media/index.html', 'utf8');
  document.body.innerHTML = html.split('<body>')[1].split('<script')[0];
  await import('../entrypoints/media/main');
  const all = document.querySelector<HTMLInputElement>('#selectAll')!;
  const download = document.querySelector<HTMLButtonElement>('#downloadSelected')!;
  const filter = (name: string) =>
    document.querySelector<HTMLButtonElement>(`[data-filter="${name}"]`)!.click();
  const count = () => document.querySelector('#selectAllLabel')?.textContent;

  await vi.waitFor(() => expect(count()).toBe('Select all (3)'));
  expect(all.disabled).toBe(false);
  all.click();
  expect(download.textContent).toContain('(3)');
  filter('motion');
  expect(count()).toBe('Select all (1)');
  expect(all.checked).toBe(false);
  expect(download.disabled).toBe(true);
  filter('image');
  expect(count()).toBe('Select all (2)');
  all.click();
  expect(download.textContent).toContain('(2)');
  expect(document.querySelectorAll('.row-check:checked')).toHaveLength(2);
});
