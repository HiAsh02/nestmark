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
    mediaHtml:
      '<div data-testid="tweetPhoto"><img src="https://pbs.twimg.com/media/fakephoto1?format=jpg&name=small" alt="Fake photo" /></div>',
  },
  {
    id: '9100000000000000005',
    handle: 'fake_tom',
    name: 'Fake Tom',
    text: 'Fifth fake bookmark about shipping small open-source tools.',
    date: '2026-12-14T09:20:00.000Z',
    mediaHtml:
      '<div data-testid="videoPlayer" aria-label="Embedded video"><video poster="https://pbs.twimg.com/ext_tw_video_thumb/fakevideo/pu/img/poster.jpg"></video></div>',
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

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const FAKE_VIDEO_URL = 'https://video.twimg.com/fake/high.mp4';
const FAKE_VIDEO_LOW_URL = 'https://video.twimg.com/fake/low.mp4';
const FAKE_VIDEO_POSTER = 'https://pbs.twimg.com/ext_tw_video_thumb/fakevideo/pu/img/poster.jpg';
const FAKE_PHOTO_URL = 'https://pbs.twimg.com/media/fakephoto1?format=jpg&name=small';

const GRAPHQL_MEDIA_FIXTURE = {
  data: {
    bookmark_timeline_v2: {
      timeline: {
        instructions: [
          {
            entries: [
              {
                content: {
                  itemContent: {
                    tweet_results: {
                      result: {
                        __typename: 'Tweet',
                        rest_id: '9100000000000000005',
                        legacy: {
                          id_str: '9100000000000000005',
                          extended_entities: {
                            media: [
                              {
                                type: 'video',
                                media_url_https: FAKE_VIDEO_POSTER,
                                original_info: { width: 1280, height: 720 },
                                video_info: {
                                  duration_millis: 9000,
                                  variants: [
                                    { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/fake/master.m3u8' },
                                    { content_type: 'video/mp4', bitrate: 500000, url: FAKE_VIDEO_LOW_URL },
                                    { content_type: 'video/mp4', bitrate: 2200000, url: FAKE_VIDEO_URL },
                                  ],
                                },
                              },
                            ],
                          },
                        },
                      },
                    },
                  },
                },
              },
            ],
          },
        ],
      },
    },
  },
};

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
      (t.mediaHtml || '') +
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
  setTimeout(() => {
    fetch('/i/api/graphql/fakequery/Bookmarks?variables=%7B%7D', { headers: { Accept: 'application/json' } }).catch(() => {});
  }, 100);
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
  // A toolbar popup is first measured in a very narrow viewport. Opening
  // popup.html in a desktop-size tab hid a regression caused by max-width:100vw.
  await popup.setViewportSize({ width: 140, height: 600 });
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.waitForSelector('#libraryCount');
  const popupWidth = await popup.evaluate(() => document.body.offsetWidth);
  assert(popupWidth === 380, 'the popup requests a usable width at initial layout');
  await popup.setViewportSize({ width: popupWidth, height: 600 });
  const checkPopupLayout = async () => {
    const layout = await popup.evaluate(() => {
      const app = document.querySelector('.app');
      const labels = document.querySelectorAll('.brand-name, .version, .stat-label, button span, #openWorkspace span');
      return {
        fits: app.scrollWidth <= app.clientWidth && app.scrollHeight <= 600,
        singleLine: Array.from(labels).every(el =>
          el.getBoundingClientRect().height < parseFloat(getComputedStyle(el).lineHeight) * 1.35),
      };
    });
    assert(layout.fits && layout.singleLine, 'popup fits without clipped or stacked controls');
  };
  await checkPopupLayout();
  await popup.waitForTimeout(400);
  assert((await popup.textContent('#statusText')) === 'Idle', 'popup starts idle');
  assert(await popup.isDisabled('#exportButton'), 'export is disabled for an empty library');

  await context.route('https://pbs.twimg.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL_PNG });
  });

  await context.route('https://x.com/**', async (route) => {
    if (route.request().url().includes('/i/api/graphql/')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(GRAPHQL_MEDIA_FIXTURE),
      });
      return;
    }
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
  await checkPopupLayout();
  assert(!(await popup.isDisabled('#exportButton')), 'export is enabled after sync');
  await popup.screenshot({ path: join(tmpdir(), 'nestmark-popup-after-sync.png') });

  // The embedded reader and its search worker must see the synced database before export.
  const [workspace] = await Promise.all([
    context.waitForEvent('page', { timeout: 10_000 }),
    popup.click('#openWorkspace'),
  ]);
  watch(workspace, 'workspace');
  await workspace.waitForURL('chrome-extension://' + extensionId + '/workspace.html');
  await workspace.locator('.position').getByText('1 of ' + TWEETS.length).waitFor();
  await workspace.getByRole('searchbox').fill('中文分词');
  await workspace.locator('.post-body mark').filter({ hasText: '中文分词' }).first().waitFor();
  await workspace.close();
  await popup.bringToFront();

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

  const videoItem = archive.items.find((item) => item.id === '9100000000000000005');
  const imageItem = archive.items.find((item) => item.id === '9100000000000000004');
  console.log(`video media: ${JSON.stringify(videoItem?.media)}`);
  assert(videoItem?.media?.[0]?.type === 'video', 'captured video is typed as video');
  assert(videoItem?.media?.[0]?.downloadUrl === FAKE_VIDEO_URL, 'highest-bitrate MP4 captured from GraphQL');
  assert(videoItem?.media?.[0]?.variants?.length === 3, 'all video variants kept');
  assert(imageItem?.media?.[0]?.type === 'image', 'DOM image is captured');
  assert(
    String(imageItem?.media?.[0]?.downloadUrl).includes('name=orig'),
    'image download URL uses original size',
  );

  // Open the Media library page from the popup.
  const [mediaPage] = await Promise.all([
    context.waitForEvent('page'),
    popup.click('#openMedia'),
  ]);
  watch(mediaPage, 'media');
  await mediaPage.waitForLoadState('domcontentloaded');
  await mediaPage.waitForSelector('.media-row, #emptyState:not([hidden])');
  await mediaPage.waitForTimeout(500);
  console.log(`media page: ${mediaPage.url()}`);
  assert(mediaPage.url().endsWith('/media.html'), 'media library page opens');

  const statPosts = (await mediaPage.textContent('#statPosts'))?.trim();
  const statMotion = (await mediaPage.textContent('#statMotion'))?.trim();
  const statImages = (await mediaPage.textContent('#statImages'))?.trim();
  console.log(`media stats: posts=${statPosts} motion=${statMotion} images=${statImages}`);
  assert(statPosts === '2', 'media library lists two posts with media');
  assert(statMotion === '1', 'media library counts the video');
  assert(statImages === '1', 'media library counts the image');
  await mediaPage.screenshot({ path: join(tmpdir(), 'nestmark-media-library-smoke.png') });

  try {
    const cdp = await context.newCDPSession(mediaPage);
    await cdp.send('Browser.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: join(userDataDir, 'downloads'),
    });
  } catch (error) {
    console.log(`download behavior note: ${error instanceof Error ? error.message : String(error)}`);
  }

  await mediaPage.click('.tab[data-filter="motion"]');
  await mediaPage.waitForSelector('.media-row .row-download');
  const motionText = await mediaPage.textContent('.media-row');
  assert(motionText?.includes('@fake_tom'), 'motion tab shows the video post');
  await mediaPage.click('.media-row .row-download');
  await mediaPage.waitForFunction(
    () => {
      const status = document.querySelector('.row-status');
      return Boolean(
        status && (status.classList.contains('is-done') || status.classList.contains('is-error')),
      );
    },
    { timeout: 15_000 },
  );
  const rowStatus = (await mediaPage.textContent('.row-status'))?.trim();
  const rowTitle = await mediaPage.getAttribute('.row-status', 'title');
  console.log(`download row status: ${rowStatus} · title=${rowTitle}`);
  assert(rowStatus?.includes('Started 1 download'), 'media download starts via background');
  assert(
    rowTitle?.includes('nestmark/fake_tom/9100000000000000005-video.mp4'),
    'background returns nested safe filename',
  );

  const downloads = await mediaPage.evaluate(
    () =>
      new Promise((resolve) => {
        chrome.downloads.search({}, (items) => resolve(items));
      }),
  );
  console.log(
    `downloads: ${JSON.stringify(
      downloads.map((entry) => ({ filename: entry.filename, url: entry.url, state: entry.state })),
    )}`,
  );
  const mediaDownloads = downloads.filter((entry) => entry.url === FAKE_VIDEO_URL);
  assert(mediaDownloads.length > 0, 'download uses the best MP4 URL');
  await mediaPage.evaluate(async (ids) => {
    for (const id of ids) {
      await new Promise((resolve) => chrome.downloads.cancel(id, () => resolve(null)));
      await new Promise((resolve) => chrome.downloads.erase({ id }, () => resolve(null)));
    }
  }, mediaDownloads.map((entry) => entry.id));

  await popup.bringToFront();
  await popup.waitForTimeout(700);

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
