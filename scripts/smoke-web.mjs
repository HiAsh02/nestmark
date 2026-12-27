// Run the production bundle against a fresh, offline browser context.
// The .test origin provides IndexedDB and module workers without a local server.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright-core';

const root = fileURLToPath(new URL('../apps/web/dist/', import.meta.url));
const origin = 'https://nestmark.test/nestmark/';
const engine = process.env.ENGINE ?? 'chromium';
const browserType = { chromium, firefox, webkit }[engine];
assert(browserType, 'Choose chromium, firefox or webkit');
const browser = await browserType.launch({
  headless: true,
  executablePath: process.env.BROWSER_PATH,
});
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.context().route('**/*', async (route) => {
    const url = route.request().url();
    if (!url.startsWith(origin)) {
      errors.push('Unexpected request: ' + url);
      return route.abort();
    }
    const path = new URL(url).pathname.slice('/nestmark/'.length);
    const file = path === '' ? 'index.html' : /^app\/?$/.test(path) ? 'app/index.html' : path;
    return route.fulfill({ path: join(root, file), contentType: types[extname(file)] });
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const rows = page.locator('.post-row');
  const fit = async (width, height = 800) => {
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
    });
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `Overflow at ${width}x${height}`,
    );
  };
  await page.goto(origin);
  // Reduced motion starts paused. Playing the sample must leave focus on the control.
  await button('Play demo').waitFor();
  await page.locator('#sample').scrollIntoViewIfNeeded();
  await button('Play demo').focus();
  await page.keyboard.press('Enter');
  await page.getByText('2 of 36', { exact: true }).waitFor();
  assert(await button('Pause demo').evaluate((el) => document.activeElement === el));
  await page.keyboard.press('Enter');
  await button('Play demo').waitFor();
  await button('Play demo').click();
  await page.getByLabel('Search sample bookmarks').fill('书签');
  await button('Play demo').waitFor();
  await page.locator('.post-body mark').waitFor();
  assert.equal(await rows.count(), 1);
  await button('Open workspace').first().click();
  await button('Load sample bookmarks').click();
  await page.getByText('1 of 36', { exact: true }).waitFor();
  for (const width of [1100, 1099, 760, 759, 375, 320]) {
    await fit(width);
    assert.equal(await page.locator('aside').isVisible(), width >= 1100);
    assert.equal(await page.locator('.reader').isVisible(), width >= 760);
  }
  await fit(568, 320);
  await fit(390);
  const list = page.locator('.post-index');
  await list.evaluate((el) => {
    el.scrollTop = 1240;
  });
  const target = page.locator('[data-row="11"]');
  await target.waitFor();
  const y = await list.evaluate((el) => el.scrollTop);
  await target.click();
  await button('Back to bookmarks').waitFor();
  await button('Next bookmark').click();
  await page.getByText('13 of 36', { exact: true }).waitFor();
  await page.goBack();
  await target.waitFor();
  assert.equal(await list.evaluate((el) => el.scrollTop), y);
  await button('Folders and filters').click();
  await page.getByRole('dialog').getByText('With media').click();
  await rows.first().waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.post-row').length === 2);
  await rows.first().click();
  await button('Back to bookmarks').click();
  await rows.first().waitFor();
  await fit(1280);
  await page.getByText('All bookmarks', { exact: true }).first().click();
  await page.getByText('1 of 36', { exact: true }).waitFor();
  await button('Move to folder').click();
  await page.getByRole('option', { name: 'Reading' }).click();
  await page.locator('.reader-page .dropdown-trigger__label').getByText('Reading').waitFor();
  await button('Organize with AI').click();
  const model = page.getByPlaceholder('gpt-4o-mini');
  await model.fill('');
  await model.pressSequentially('test/model');
  assert.equal(await model.inputValue(), 'test/model');
  await page.keyboard.press('Escape');
  const search = page.getByLabel('Search bookmarks', { exact: true });
  await search.fill('书签');
  await page.locator('.post-body mark').waitFor();
  await button('Export').click();
  assert.equal(await page.getByLabel('Export scope').inputValue(), 'results');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('JSON archive').click(),
  ]);
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(exported.items.length, 1);
  assert.match(exported.items[0].text, /书签/);
  // Exercise paging, sample replacement and long unbroken names in a fresh import.
  const fixture = Array.from({ length: 68 }, (_, i) => ({
    ...exported.items[0],
    id: String(8000 + i),
    url: 'https://x.com/example/status/' + (8000 + i),
    source: 'bookmarks',
    folder: '技術'.repeat(36),
    text: 'Archive ' + i + ' ' + 'x'.repeat(350) +
      '\n\n文字版：\nhttps://\nexample.org/a/123\nxyz\n…' +
      '\n\n参考 https://example.org/notes?q=test。\nlast line',
  }));
  await page
    .locator('input[type=file]')
    .setInputFiles({
      name: 'local.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(fixture)),
    });
  await button('Import 68 bookmarks').click();
  await page.getByText('1 of 68', { exact: true }).waitFor();
  await list.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.locator('[data-row="61"]').click();
  await page.getByText('62 of 68', { exact: true }).waitFor();
  assert.match(await page.locator('.post-body').innerText(), /last line$/);
  const original = page.locator('.reading-link');
  assert.equal(await original.getAttribute('href'), await page.locator('a.post-link').getAttribute('href'));
  assert.match(await original.innerText(), /查看原帖/);
  assert.equal(await original.locator('strong').innerText(), 'example.org');
  assert.equal(await page.locator('.inline-link').getAttribute('href'), 'https://example.org/notes?q=test');
  await button('Move to folder').click();
  await page.getByRole('option', { name: 'Unsorted' }).click();
  await page.locator('.reader-page .dropdown-trigger__label').getByText('Unsorted').waitFor();
  assert.equal(await page.locator('.position').textContent(), '62 of 68');
  await fit(320);
  await page.getByRole('button', { name: 'Folders and filters' }).click();
  await page.getByRole('dialog').getByText('Unsorted', { exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.post-row').length === 1);
  await rows.first().click();
  await button('Back to bookmarks').waitFor();
  await fit(320);
  assert(await original.isVisible());
  assert(await page.locator('.reader-scroll').evaluate((el) => el.scrollWidth <= el.clientWidth));
  assert.deepEqual(errors, []);
  console.log(`Web smoke passed in ${engine} ${browser.version()}`);
} finally {
  await browser.close();
}
