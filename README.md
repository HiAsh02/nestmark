# Nestmark

**Your X bookmarks, finally yours.** An open-source, local-first archive for X bookmarks: a lightweight browser extension captures them from your signed-in bookmarks timeline, resolves downloadable videos, GIFs and images, and a built-in workspace searches, organizes and exports them in the same browser.

No account. No backend. No telemetry. No subscription. MIT licensed.

**Live website:** https://hiash02.github.io/nestmark/ · **Workspace:** https://hiash02.github.io/nestmark/app

中文简介：Nestmark 是一个开源、本地优先的 X（Twitter）书签归档工具，同步后点扩展里的「Open workspace」即可阅读、搜索和整理，无需手动导入。网页版数据独立，可用 JSON 备份跨设备迁移。扩展负责从已登录的 X 书签页抓取书签并捕获视频、GIF、原图等媒体地址，内置 Media library 可直接把最佳画质 MP4 / GIF（以 MP4 循环格式保存）/ 原图交给浏览器下载；网站在浏览器本地完成导入、全文搜索、文件夹整理、BYOK AI 分类和 JSON / Markdown / CSV 导出。归档和搜索在本地完成。媒体请求会访问 X，开启远程图片会访问图片来源，使用 AI 会将所选书签内容和文件夹信息发送给你配置的服务商。

---

## Current status (extension v0.2.0)

This repository contains a working, buildable MVP. It is honest about what is finished and what still needs live testing:

**Features and test coverage**

- **Extension (Manifest V3, WXT + TypeScript)**
  - Captures bookmarks from the top of the rendered Bookmarks timeline (`x.com/i/bookmarks` or the Bookmarks tab in `x.com/i/history`) while auto-scrolling, parses text, visible article titles and excerpts, author, timestamp, media, link cards and engagement metrics, deduplicates, and stores the results in extension IndexedDB. A scan ending after no new rows appear does not guarantee that X rendered every bookmark. Leaving the timeline interrupts the scan.
  - A `MAIN`-world hook passively observes X's own GraphQL responses (`Bookmarks`, `TweetDetail`, `TweetResult*`, etc.) on Bookmarks and post detail pages, even outside a scan. Only saved bookmarks receive persistent metadata. The hook extracts direct media data: every `video/mp4` and HLS variant, the best-bitrate MP4 URL, poster, duration, dimensions, photo original/small URLs, GIF (stored by X as silent MP4) and retweet media. It never calls X's private API itself or blocks page requests.
  - **Media library page** (`media.html`, opened from the popup): filters all/videos & GIFs/images, lists media-bearing bookmarks, supports select-all, bulk and per-post downloads, a 2-worker download queue, per-row status, and retry after opening an uncached post on X.
  - Downloads stream directly from X's CDN through the browser download manager into `Downloads/nestmark/<handle>/<tweetId>-video.mp4` (or `-gif.mp4`, `-N.jpg`, etc.). No memory buffering, no server, no re-encoding. Media cache avoids repeat lookups.
  - Fallback resolver uses X's public embed endpoint (`cdn.syndication.twimg.com/tweet-result`) for posts without captured media. X aggressively bot-protects this endpoint (403/429 observed in testing); when it fails, the UI asks you to open the post on X once so the hook captures it, then retry.
  - **Open workspace** opens the packaged reader and shares the extension's existing IndexedDB library. A completed scan refreshes open readers. X images are enabled by default in this view and can be disabled in settings.
  - The popup also offers Sync / Stop, an archive count, JSON backup, Media library and two-step Clear. Its optional website link is separate.
  - The browser smoke test targets a simulated `x.com/i/bookmarks` timeline and GraphQL fixture: auto-scroll capture, late/early postMessage handshake replay, 10 tweets including Chinese text and metrics, video enrichment (highest-bitrate MP4 from 3 variants), Media library counts/filter/download initiation, JSON export, and clear. `npm run smoke:extension` covers all of it.
- **Website workspace (`/app`, React + Vite + TypeScript, pure client-side)**
  - Imports Nestmark JSON and NDJSON archives by file picker or drag-and-drop; merges without losing existing folders/tags or downgrading captured media to poster placeholders.
  - On-device full-text search in a Web Worker using MiniSearch, with `Intl.Segmenter` Chinese word segmentation and prefix/fuzzy matching.
  - Folder filtering, inline folder reassignment, new folders, removal, source filter, media filter, sort modes.
  - A virtualized index sits beside the full saved post. At 1100 CSS pixels and above, folders stay visible. Below 1100, use the menu to reach folders and AI. Below 760, tap a row to read and return to the same list position with Back.
  - Export all bookmarks or the entire filtered result, including unloaded pages, as JSON, Markdown or CSV. The menu shows counts and defaults to results when filters are active.
  - Read saved text, tags, dates and links locally. Avatars and thumbnails are off until you enable **Load remote images** in Workspace settings.
  - Optional **BYOK AI organization**: uses your own OpenAI-compatible endpoint/key to suggest folders for up to 30 bookmarks across the library per run. Review changes before applying them. Saving a key is optional.
  - Built-in 36-bookmark sample archive (including one image and one video) for trying the workspace without the extension. Importing real bookmarks replaces the built-in samples in the same transaction.
  - The web smoke test exercises the built site in a fresh browser context. Unit tests cover AI suggestions with a simulated provider.
- **Shared core (`@nestmark/core`)**: versioned archive schema, defensive parsing/validation, URL sanitization, media normalization and variant merging, folder/tag-preserving merge semantics, JSON/Markdown/CSV serialization, demo data. Unit tested with Vitest.

**Not yet verified or not implemented**

- **Live signed-in X capture** depends on the rendered page. X can change the structure of posts, media links and article previews. Captured article summaries only contain the text visible on the timeline.
- **Beyond the scroll ceiling**: the MVP captures what X renders as the bookmarks timeline scrolls. It does **not** yet replay X's internal cursor API to go past X's ~3,200-item scroll cap.
- **Media download scope**: native tweet photos, videos and animated GIFs are supported. Media inside cards (some video cards), X Spaces audio, HLS-only videos without a progressive MP4, live streams, and age-restricted/protected posts without opening them while signed in are not directly supported. There is no quality picker yet — Nestmark always picks the highest-bitrate `video/mp4` variant.
- **GIF format**: X stores animated GIFs as silent MP4 loops. Nestmark saves that native file as `.mp4` (same default as Media Harvest, Twivido, yt-dlp and gallery-dl). Converting to a real `.gif` would require ffmpeg/ffmpeg.wasm and is intentionally out of scope for the zero-backend, small-bundle MVP. Cobalt does server-side GIF conversion with ffmpeg.
- **Multi-device use** requires a JSON backup. The optional web workspace has its own browser storage.
- **Firefox / Safari**: Chromium (Chrome, Edge, Brave, Arc) is the first target. A Firefox build script exists (`npm run build:extension:firefox`) but is untested; Safari is unsupported.
- **BYOK AI** was tested with a mocked provider response, not a live paid API key; live use requires an OpenAI-compatible endpoint that allows browser (CORS) requests.
- **Not in scope for v0.2**: likes/following/lists sync, bulk destructive actions (unfollow, delete tweets, unlike), scheduled sync, cloud/multi-device sync, mobile apps.

---

## Architecture

```mermaid
flowchart LR
  X["x.com/i/bookmarks (signed-in tab)"] --> EXT["Extension capture (DOM + MAIN-world GraphQL hook)"]
  EXT --> EDB[("Extension IndexedDB: items + media cache")]
  EDB --> Reader["Built-in workspace and local search"]
  EDB --> JSON["Export .nestmark.json"]
  JSON --> WS["Static website /app"]
  WS --> WDB[("Browser IndexedDB")]
  WS --> WK["Web Worker search index (MiniSearch)"]
  WS --> OUT["Export JSON / Markdown / CSV"]
  EDB --> ML["Media library page (media.html)"]
  ML --> DL["browser.downloads.download"]
  DL --> CDN["X CDN: video.twimg.com / pbs.twimg.com"]
  WS -. "optional, BYOK" .-> AI["Your OpenAI-compatible provider"]
```

- **Extension is thin and local**: capture + media cache + download trigger. No server, no remote code, no third-party downloader.
- **Workspace is the product UI**: search, organization, export and AI calls happen in the browser tab.
- **Shared archive format** (`@nestmark/core`) keeps both sides independent and makes backups portable.

### Extension permissions

- `storage`, `unlimitedStorage` — popup settings, IndexedDB library and media cache quota.
- `downloads` — hand direct media URLs to the browser download manager (files stream straight to disk).
- Host permissions:
  - `https://x.com/*` — inject the capture script and passive media hook on X.
  - `https://pbs.twimg.com/*`, `https://video.twimg.com/*` — direct image/poster/video downloads.
  - `https://cdn.syndication.twimg.com/*` — best-effort public fallback resolver for posts without captured media.
- No `declarativeNetRequest`, no `<all_urls>`, no remote scripts, no analytics.

Sync and downloads run on explicit user actions. The extension does not modify posts or bookmarks on X. Download requests may use the post ID at X’s public embed endpoint if a direct URL is missing.

---

## Quick start

Requirements: Node.js 22+ (developed on 22.18) and npm 10+.

```bash
npm install
npm run dev:web        # http://127.0.0.1:5173
npm run build:extension
```

### 1. Try the workspace

Try the sample on the landing page without writing to your library. For the full experience, open `http://127.0.0.1:5173/app` or choose **Open workspace**. In an empty workspace, choose **Load sample bookmarks**. Search for `书签`, move a post to another folder or try **With media**. Press `/` to focus search and use the arrow keys on a result to read adjacent posts.

On a phone or tablet, transfer a JSON archive from your desktop and use **Import**. The website stores a separate copy on each browser. Capture and media downloads still require the desktop extension. See [Design notes](DESIGN.md) for layout and interaction details.

### 2. Load the extension (Chrome / Edge)

1. Run `npm run build:extension`. The unpacked build is written to `apps/extension/.output/chrome-mv3`.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Choose **Load unpacked** and select `apps/extension/.output/chrome-mv3`.
4. Open `x.com/i/bookmarks` while signed in. If X redirects to History, keep **Bookmarks** selected and wait for your posts to appear.
5. Click the Nestmark toolbar icon and press **Sync X bookmarks**. Keep the tab open; the popup shows progress and stops when the timeline stops growing. X's own GraphQL responses are captured passively while scrolling, giving videos/GIFs direct MP4 URLs and photos original-size URLs.
6. Press **Open workspace** to browse your saved posts. **Export JSON** creates a backup for another device or the optional website.

### 3. Download videos, GIFs and images

- In the popup, press **Media library**.
- Filter **All media**, **Videos & GIFs**, or **Images**, pick individual posts or **Select all**, then press **Download selected** (or the per-row **Download** button).
- Files are saved by the browser to `Downloads/nestmark/<handle>/`:
  - video: highest-bitrate `video/mp4`, filename `<tweetId>-video.mp4` (multi-media posts get `-1`, `-2`, …);
  - GIF: X's native silent MP4 loop, `<tweetId>-gif.mp4`;
  - image: original-size `<tweetId>.<ext>` (`name=orig`).
- For posts synced before this feature existed (or if X blocked the public fallback), the row shows **Needs capture on X** or an error with **Open on X ↗**. Open that post once in the same browser, return to the Media library, and press **Retry**. The hook caches its media and the download starts without leaving your browser.
- Both **Open workspace** links open the local extension view. The secondary website link under **Settings** is configurable for self-hosting.

The extension and its bundled workspace use one library. The website keeps an independent copy. **Clear local library** in the extension removes bookmarks, sync history and the media cache. **Clear web workspace** removes the site’s bookmarks. **Forget AI settings & key** deletes saved provider settings. Neither clears downloaded files. Close X tabs to discard temporary page buffers.

---

## Deployment (GitHub Pages)

The website is deployed automatically to GitHub Pages by [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml):

- **Site URL:** https://hiash02.github.io/nestmark/
- **Workspace URL:** https://hiash02.github.io/nestmark/app
- **Trigger:** pushes to `main` that touch `apps/web/**`, `packages/core/**`, `scripts/prepare-pages.mjs`, dependencies or the workflow itself; also manual `workflow_dispatch`.
- **Pages source:** GitHub Actions (`build_type: workflow`). No `gh-pages` branch is needed.

How the project-site subpath is handled:

- `apps/web/vite.config.ts` builds with `base: '/nestmark/'` (local `npm run dev:web` still serves at `/`).
- `apps/web/src/App.tsx` and `Landing.tsx` derive routes/links from `import.meta.env.BASE_URL`, so `/nestmark/app` resolves to the workspace on Pages and `/app` works locally.
- `scripts/prepare-pages.mjs` runs after `vite build` and writes `app/index.html` (HTTP 200 for the workspace without server rewrites), `404.html` (SPA fallback), `.nojekyll`, `sitemap.xml`.
- `npm run build:web` produces the deployable `apps/web/dist` folder. To preview the production build locally, run `npm run preview -w @nestmark/web` and open `http://127.0.0.1:4173/nestmark/`.

To deploy from your own fork or repository name, update the base path in `apps/web/vite.config.ts`, the URLs in `scripts/prepare-pages.mjs` / `apps/web/public/robots.txt` / `apps/web/index.html`, and the `DEFAULT_WEB_APP_URL` in the extension popup and media pages.

---

## Archive format

A `.nestmark.json` file is a versioned, plain JSON document (schema v1, additive optional media fields):

```json
{
  "schemaVersion": 1,
  "generator": "nestmark-extension/0.1.0",
  "exportedAt": "2026-12-23T03:56:20.000Z",
  "source": "extension",
  "items": [
    {
      "id": "9100000000000000005",
      "url": "https://x.com/fake_tom/status/9100000000000000005",
      "author": { "handle": "fake_tom", "name": "Fake Tom" },
      "text": "A saved post about open-source tools…",
      "createdAt": "2026-12-14T09:20:00.000Z",
      "capturedAt": "2026-12-23T03:56:15.000Z",
      "media": [
        {
          "type": "video",
          "url": "https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/high.mp4",
          "thumbnailUrl": "https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/poster.jpg",
          "downloadUrl": "https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/high.mp4",
          "variants": [
            { "url": "https://video.twimg.com/ext_tw_video/1/pu/pl/master.m3u8", "contentType": "application/x-mpegurl" },
            { "url": "https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/640x360/low.mp4", "contentType": "video/mp4", "bitrate": 500000 },
            { "url": "https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/high.mp4", "contentType": "video/mp4", "bitrate": 2200000 }
          ],
          "width": 1280,
          "height": 720,
          "durationMs": 9000
        }
      ],
      "metrics": { "replies": 3, "likes": 12, "bookmarks": 4 },
      "source": "bookmarks"
    }
  ],
  "meta": { "syncedAt": "2026-12-23T03:56:20.000Z" }
}
```

The workspace also accepts a bare JSON array of items or newline-delimited JSON (NDJSON). Every imported URL is restricted to `http(s)`, and invalid items are skipped with a warning in the import preview. Re-importing never replaces captured video variants with DOM poster placeholders.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev:web` | Vite dev server for landing page + `/app` workspace (`127.0.0.1:5173`) |
| `npm run build:web` | Type-check and build the static website into `apps/web/dist` |
| `npm run dev:extension` | WXT dev mode for the extension |
| `npm run build:extension` | Build Chromium MV3 extension into `apps/extension/.output/chrome-mv3` |
| `npm run build:extension:firefox` | Build experimental Firefox MV2 variant (untested in Firefox) |
| `npm run build` | Build website and extension |
| `npm test` | Run Vitest unit and integration tests |
| `npm run typecheck` | Type-check all workspaces |
| `npm run smoke:web` | Check search, mobile navigation, folder changes, file import and filtered JSON export in a browser |
| `npm run smoke:extension` | End-to-end extension test in Microsoft Edge against a simulated X timeline + GraphQL fixture, including Media library download initiation |

Run `npm run build:web` before `npm run smoke:web`. Set `ENGINE` to `chromium` (default), `firefox` or `webkit`. Use a matching Playwright browser build, installed with `npx playwright-core install chromium` for example, or set `BROWSER_PATH` to a compatible executable. The test serves the built assets through Playwright routing, blocks outside requests and uses only fixtures.

`smoke:extension` requires Microsoft Edge at the default Windows path (override with `BROWSER_PATH`) and a fresh `npm run build:extension`. It opens a browser, loads the real unpacked extension, syncs a fake X timeline, verifies GraphQL media capture and IndexedDB counts, downloads and parses the exported JSON, opens the Media library, verifies filters/counts and download initiation, and clears the library.

---

## Project structure

```text
apps/
  extension/               Manifest V3 extension (WXT + TypeScript)
    entrypoints/background.ts   Sync state, media cache, resolver, downloads, message routing
    entrypoints/content.ts      Auto-scroll capture + media postMessage bridge
    entrypoints/x-hook.content.ts  MAIN-world passive fetch/XHR GraphQL media capture
    entrypoints/media/          Media library page (filters, selection, download queue)
    entrypoints/popup/          Popup UI (vanilla TypeScript)
    lib/x-parser.ts             DOM → ArchiveItem parser
    lib/x-media.ts              Media entity/variant extraction, GraphQL traversal, fallback resolver, filenames
    lib/db.ts                   Extension IndexedDB v2 (items, meta, media cache)
  web/                     Static site + local workspace (React + Vite)
    src/landing/                Marketing page
    src/workspace/              /app workspace: DB, search worker, AI, virtualized feed
    src/components/             Shared Logo and Modal
packages/
  core/                    Shared schema, validation, media normalization/merge, exports, demo data
scripts/
  generate-icons.mjs       Generates extension PNG icons and web favicon
  smoke-extension.mjs      Playwright-driven extension smoke test
```

---

## Performance notes

- **Downloads stream, never buffer**: `browser.downloads.download` hands the X CDN URL to the browser, so large videos do not pass through extension JS memory or a server. Two posts are resolved/started concurrently in the Media library queue.
- **Media capture is passive and cheap**: the MAIN-world hook only parses relevant GraphQL operations (`Bookmarks`, `TweetDetail`, `TweetResult*`, etc.), skips user/core subtrees, caps traversal nodes, and never blocks X's own requests.
- **Media cache**: resolved/captured media is stored per tweet ID in IndexedDB, so retries and repeated downloads skip network lookups. Re-syncs merge media by richness instead of downgrading MP4 variants to posters.
- **Search off the UI thread**: MiniSearch runs in a dedicated Web Worker. Imports, AI changes and cross-tab notifications trigger a rebuild. Individual edits send deltas. Search returns IDs and the feed fetches loaded pages from IndexedDB.
- **Virtualized index**: the list renders visible fixed-height previews with a four-row buffer. The reading pane renders the selected post at its natural height.
- **Atomic import**: One IndexedDB transaction covers the entire import. Progress is reported every 400 items. Existing local folders and intentional moves to Unsorted take precedence over stale exports. Tags are combined. Use strings for long X IDs.
- **Chinese + English tokenization**: NFKC normalization, thousand-separator cleanup, `Intl.Segmenter` for CJK words, prefix + fuzzy search.
- **Code splitting**: the landing sample shares the index and reader with the workspace. IndexedDB access and the search worker load on `/app`. Source Serif 4 is served locally under the [SIL Open Font License](apps/web/public/SourceSerif-LICENSE.txt).
- **BYOK AI**: capped at 30 bookmarks per run (text truncated to 700 characters each).

---

## Design notes (research: cobalt.tools and peers)

We reviewed cobalt (`imputnet/cobalt`), Twivido, Media Harvest and yt-dlp/gallery-dl before choosing this design:

- **Cobalt** is a server-side downloader with a clean API (`tunnel` / `redirect` / `picker` / `local-processing`), quality options and ffmpeg-powered GIF conversion. Its API is AGPL-3.0 and web frontend CC-BY-NC-SA-4.0; the public `api.cobalt.tools` instance is Turnstile-protected and documented as not intended for third-party projects without permission. Self-hosting adds a server, ffmpeg and operating cost. We adopted its lessons (highest-bitrate variant selection, multi-media picker data, GIF reality) but no cobalt code and no server dependency.
- **Twivido / Media Harvest** show the value of doing everything in the browser extension and saving native media directly. Twivido relies on the public syndication endpoint (public tweets only, and it can be blocked). Passive capture of the signed-in page's own GraphQL responses is more reliable, works for protected/age-restricted content the user can already view, and avoids extra requests.
- **yt-dlp / gallery-dl** research confirms that X serves most videos as several `video/mp4` variants plus an HLS playlist, that bitrate is a better pick than resolution, and that X GIFs are silent MP4s. Our extractor therefore picks the highest-bitrate MP4 and labels GIFs honestly as `GIF · MP4`.

Cobalt-style real `.gif` conversion, quality pickers, and HLS remuxing are deliberate non-goals for the zero-backend MVP; the archive already keeps every variant so a future ffmpeg.wasm or optional self-hosted resolver can build on it.

---

## Privacy and security

- Bookmark and media data never touch a Nestmark server; there is no Nestmark server.
- The extension requests the minimum permissions needed to read the signed-in bookmarks page, capture media metadata from X's responses, and hand direct CDN URLs to the download manager.
- The workspace stores the library in IndexedDB for the origin serving `/app`. Image previews are optional and request the URLs in the archive when enabled.
- BYOK AI sends the selected bookmarks' id, author, truncated text and folder names directly from the browser to the provider you configure. Remembering the API key in `localStorage` is opt-in. Use **Forget AI settings & key** to remove it.
- See [PRIVACY.md](PRIVACY.md) for a standalone privacy policy suitable for store listings.

---

## Roadmap

1. **Cursor-based deep sync** for X bookmarks to go beyond the ~3,200 scroll cap, with fallback to the current DOM capture.
2. **Live X verification** of the GraphQL hook and DOM parser against real signed-in accounts; fixture updates as X changes.
3. **Media upgrades**: optional video quality picker, media-card/Spaces support, and an optional ffmpeg.wasm `.gif` converter outside the default bundle.
4. Improve article previews and offline access for saved media.
5. **More sync scopes**: likes, own posts.
6. **Firefox** build and store publishing; Chrome Web Store and Edge Add-ons listings.
7. **SEO content surface** on the static site: guides, honest comparisons, and client-side tools that work on exported archives.
8. **Optional paid conveniences** (e.g., encrypted multi-device sync) that never lock the local core.

---

## Contributing

Issues and pull requests are welcome. Please keep the local-first, no-backend guarantees intact, add tests for parser/exporter/media/search changes, and run `npm test`, `npm run typecheck`, `npm run build`, and `npm run smoke:extension` before opening a PR.

Nestmark is an independent implementation. Do not copy source code, copy, UI assets or trademarks from cobalt, Twillot, Media Harvest, Twivido or X Corp.

## License

MIT — see [LICENSE](LICENSE).

Nestmark is not affiliated with X Corp. X is a trademark of X Corp. Only download media you have the right to save, and use the extension responsibly and in accordance with X's terms and rate limits.
