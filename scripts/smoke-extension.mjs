import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXTENSION_PATH = join(ROOT, 'apps/extension/.output/chrome-mv3');
const BROWSER_PATH =
  process.env.BROWSER_PATH ??
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const userDataDir = mkdtempSync(join(tmpdir(), 'nestmark-extension-smoke-'));

const TWEETS = [
  {
    id: '9100000000000000001',
    handle: 'fake_maya',
    name: 'Fake Maya',
    text: 'First fake bookmark about local-first archives and browser extensions.',
    date: '2026-12-18T09:20:00.000Z',
  },
  {
    id: '9100000000000000002',
    handle: 'fake_jonas',
    name: 'Fake Jonas',
    text: 'Second fake bookmark about search indexing and instant results.',
    date: '2026-12-17T09:20:00.000Z',
  },
  {
    id: '9100000000000000003',
    handle: 'fake_priya',
    name: 'Fake Priya',
    text: 'Third fake bookmark about privacy and local storage.',
    date: '2026-12-16T09:20:00.000Z',
  },
  {
    id: '9100000000000000004',
    handle: 'fake_lin',
    name: 'Fake Lin',
    text: '第四条测试书签：关于中文分词和本地全文搜索。',
    date: '2026-12-15T09:20:00.000Z',
  },
  {
    id: '9100000000000000005',
    handle: 'fake_tom',
    name: 'Fake Tom',
    text: 'Fifth fake bookmark about shipping small open-source tools.',
    date: '2026-12-14T09:20:00.000Z',
  },
  {
    id: '9100000000000000006',
    handle: 'fake_sora',
    name: 'Fake Sora',
    text: 'Sixth fake bookmark about typography and design systems.',
    date: '2026-12-13T09:20:00.000Z',
  },
  {
    id: '9100000000000000007',
    handle: 'fake_devon',
    name: 'Fake Devon',
    text: 'Seventh fake bookmark about BYOK AI classification.',
    date: '2026-12-12T09:20:00.000Z',
  },
  {
    id: '9100000000000000008',
    handle: 'fake_amara',
    name: 'Fake Amara',
    text: 'Eighth fake bookmark about empty states and onboarding.',
    date: '2026-12-11T09:20:00.000Z',
  },
  {
    id: '9100000000000000009',
    handle: 'fake_maya',
    name: 'Fake Maya',
    text: 'Ninth fake bookmark about weekly reviews of saved posts.',
    date: '2026-12-10T09:20:00.000Z',
  },
  {
    id: '9100000000000000010',
    handle: 'fake_jonas',
    name: 'Fake Jonas',
    text: 'Tenth fake bookmark about export formats and owning your data.',
    date: '2026-12-09T09:20:00.000Z',
  },
];

function fakeXHtml() {
  const tweetsJson = JSON.stringify(TWEETS).replace(/</g, '\\u003c');
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Fake X bookmarks</title>
<style>
  html, body { margin: 0; height: 100%; font-family: sans-serif; }
  #app { display: flex; height: 100vh; }
  #primary { width: 420px; height: 360px; overflow-y: auto; border-right: 1px solid #ccc; }
  article { display: block; min-height: 168px; padding: 14px; border-bottom: 1px solid #ddd; }
</style>
</head>
<body>
<div id="app"><div id="primary" data-testid="primaryColumn"><div id="timeline"></div></div></div>
<script>
  const tweets = ${tweetsJson};
  let rendered = 0;
  let loading = false;
  function articleHtml(t) {
    return '<article data-testid="tweet">' +
      '<div data-testid="User-Name">' +
        '<a href="/' + t.handle + '"><span>' + t.name + '</span></a>' +
        '<a href="/' + t.handle + '"><span>@' + t.handle + '</span></a>' +
        '<a href="/' + t.handle + '/status/' + t.id + '"><time datetime="' + t.date + '">' + t.date.slice(0, 10) + '</time></a>' +
      '</div>' +
      '<div data-testid="tweetText"></div>' +
      '<button data-testid="reply" aria-label="3 Replies. Reply"></button>' +
      '<button data-testid="like" aria-label="12 Likes. Like"></button>' +
      '<button data-testid="bookmark" aria-label="4 Bookmarks. Bookmarked"></button>' +
    '</article>';
  }
  function appendBatch(count) {
    const timeline = document.getElementById('timeline');
    for (let i = 0; i < count && rendered < tweets.length; i += 1, rendered += 1) {
      const t = tweets[rendered];
      timeline.insertAdjacentHTML('beforeend', articleHtml(t));
      const article = timeline.lastElementChild;
      article.querySelector('[data-testid="tweetText"]').textContent = t.text;
    }
  }
  appendBatch(4);
  const scroller = document.getElementById('primary');
  scroller.addEventListener('scroll', () => {
    if (loading) return;
    if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 20) {
      loading = true;
      setTimeout(() => { appendBatch(3); loading = false; }, 250);
    }
  });
</script>
</body>
</html>`;
}

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

const context = await chromium.launchPersistentContext(userDataDir, {
  executablePath: BROWSER_PATH,
  headless: process.env.HEADLESS === 'true',
  acceptDownloads: true,
  args: [
    `--disable-extensions-except=${EXTENSION_PATH}`,
    `--load-extension=${EXTENSION_PATH}`,
    '--no-first-run',
    '--no-default-browser-check',
  ],
});

const errors = [];
const watch = (page, label) => {
  page.on('pageerror', (error) => errors.push(`${label} pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${label} console: ${message.text()}`);
  });
};

try {
  let [serviceWorker] = context.serviceWorkers();
  if (!serviceWorker) {
    serviceWorker = await context.waitForEvent('serviceworker', { timeout: 10_000 });
  }
  const extensionId = new URL(serviceWorker.url()).host;
  console.log(`extension id: ${extensionId}`);

  const popup = await context.newPage();
  watch(popup, 'popup');
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.waitForSelector('#libraryCount');
  await popup.waitForTimeout(400);
  assert((await popup.textContent('#statusText')) === 'Idle', 'popup starts idle');
  assert(await popup.isDisabled('#exportButton'), 'export is disabled for an empty library');

  await context.route('https://x.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fakeXHtml() });
  });

  const xPage = await context.newPage();
  watch(xPage, 'xpage');
  await xPage.goto('https://x.com/i/bookmarks', { waitUntil: 'domcontentloaded' });
  await xPage.waitForSelector('article[data-testid="tweet"]');
  await xPage.bringToFront();
  await xPage.waitForTimeout(600);

  // Click Sync from the popup page while the fake X bookmarks tab is active.
  await popup.evaluate(() => {
    document.getElementById('syncButton')?.click();
  });

  const statusOf = () =>
    popup.evaluate(
      () =>
        new Promise((resolve) => {
          chrome.runtime.sendMessage({ type: 'SYNC_STATUS' }, (response) => resolve(response));
        }),
    );

  let status = null;
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline) {
    await popup.waitForTimeout(500);
    status = await statusOf();
    if (status && ['complete', 'stopped', 'error'].includes(status.status)) break;
  }

  console.log(`sync status: ${JSON.stringify(status)}`);
  assert(status && status.status === 'complete', 'sync completes');
  assert(status.captured === TWEETS.length, `captured ${TWEETS.length} unique tweets`);
  assert(status.archivedTotal === TWEETS.length, 'library stores all tweets');

  // Verify the popup UI reflects the completed run.
  await popup.bringToFront();
  await popup.waitForTimeout(1200);
  const countText = (await popup.textContent('#libraryCount'))?.trim();
  const statusText = (await popup.textContent('#statusText'))?.trim();
  console.log(`popup after sync: count=${countText} status=${statusText}`);
  assert(countText === String(TWEETS.length), 'popup count updates');
  assert(statusText === 'Done', 'popup status becomes Done');
  assert(!(await popup.isDisabled('#exportButton')), 'export is enabled after sync');
  await popup.screenshot({ path: join(tmpdir(), 'nestmark-popup-after-sync.png') });

  // Verify the exported JSON archive contains the captured tweets.
  const [download] = await Promise.all([
    popup.waitForEvent('download', { timeout: 10_000 }),
    popup.click('#exportButton'),
  ]);
  const downloadPath = await download.path();
  const archive = JSON.parse(readFileSync(downloadPath, 'utf8'));
  console.log(`exported: ${download.suggestedFilename()} · ${archive.items.length} items`);
  assert(archive.items.length === TWEETS.length, 'exported archive has all tweets');
  assert(
    archive.items.some((item) => item.text.includes('中文分词')),
    'exported archive keeps UTF-8 text',
  );
  assert(
    archive.items.some((item) => item.metrics?.likes === 12),
    'exported archive keeps parsed metrics',
  );

  // Clear the local library using the two-step confirmation.
  await popup.click('#clearButton');
  await popup.waitForTimeout(150);
  assert(
    (await popup.textContent('#clearLabel'))?.includes('Click again'),
    'clear button asks for confirmation',
  );
  await popup.click('#clearButton');
  await popup.waitForTimeout(900);
  assert((await popup.textContent('#libraryCount'))?.trim() === '0', 'clear empties the library');
  assert(await popup.isDisabled('#exportButton'), 'export disabled after clear');

  console.log(`errors: ${JSON.stringify(errors)}`);
  assert(errors.length === 0, 'no runtime errors');
  console.log('extension smoke test passed');
} finally {
  await context.close();
  rmSync(userDataDir, { recursive: true, force: true });
}
