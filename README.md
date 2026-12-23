# Nestmark

**Your X bookmarks, finally yours.** An open-source, local-first archive for X bookmarks: a lightweight browser extension captures them from your signed-in bookmarks timeline, and a static website workspace searches, organizes and exports them entirely inside your browser.

No account. No backend. No telemetry. No subscription. MIT licensed.

中文简介：Nestmark 是一个开源、本地优先的 X（Twitter）书签归档工具，由「浏览器扩展 + 纯静态网页工作台」组成。扩展负责从已登录的 X 书签页抓取书签；网站在浏览器本地完成导入、全文搜索、文件夹整理、BYOK AI 分类和 JSON / Markdown / CSV 导出。数据不上传服务器。

---

## Current status (v0.1.0 MVP)

This repository contains a working, buildable MVP. It is honest about what is finished and what still needs live testing:

**Working and verified**

- **Extension (Manifest V3, WXT + TypeScript)**
  - Captures bookmarks from the rendered `x.com/i/bookmarks` timeline while auto-scrolling, parses text, author, timestamp, media thumbnails, link cards and engagement metrics, deduplicates, and stores them in extension IndexedDB.
  - Stops when the list stops growing, reports progress, can be stopped, and survives a background-worker restart mid-run.
  - Popup supports Sync / Stop, library count, Export JSON, two-step Clear, configurable workspace URL, and opening the workspace.
  - Verified end-to-end in Microsoft Edge against a simulated `x.com/i/bookmarks` timeline (auto-scroll, 10 tweets, UTF-8/Chinese text, metrics, export, clear). See `npm run smoke:extension`.
- **Website workspace (`/app`, React + Vite + TypeScript, pure client-side)**
  - Imports Nestmark JSON and NDJSON archives by file picker or drag-and-drop; merges without losing existing folders/tags.
  - On-device full-text search in a Web Worker using MiniSearch, with `Intl.Segmenter` Chinese word segmentation and prefix/fuzzy matching.
  - Folder filtering, inline folder reassignment, new folders, removal, source filter, media filter, sort modes.
  - Virtualized two-column feed; pagination loads more results on demand.
  - Exports JSON archive, Markdown (Obsidian-friendly), and CSV.
  - Optional **BYOK AI organization**: uses your own OpenAI-compatible endpoint/key to suggest and apply folders for up to 30 bookmarks per run. The key never leaves your browser except to the provider you configure.
  - Built-in 36-bookmark sample archive for trying everything without the extension.
  - Verified in the browser preview at desktop and mobile widths, including 5,036 imported bookmarks and 8 ms searches over ~5,000 matches; AI flow verified with a mocked provider response.
- **Shared core (`@nestmark/core`)**: versioned archive schema, defensive parsing/validation, merge semantics, URL sanitization, JSON/Markdown/CSV serialization, demo data. Unit tested with Vitest.

**Not yet verified or not implemented**

- **Live signed-in X capture**: the parser targets X's current `data-testid` structure and was tested against a faithful fixture, not a live X account. X changes its DOM regularly; expect selector maintenance.
- **Beyond the scroll ceiling**: the MVP captures what X renders as the bookmarks timeline scrolls. It does **not** yet replay X's internal cursor API to go past X's ~3,200-item scroll cap. That is the main roadmap item for parity with closed-source alternatives.
- **Direct extension → workspace handoff**: the MVP flow is Sync → Export JSON → Import/drop into the workspace. A one-click handoff is planned.
- **Firefox / Safari**: Chromium (Chrome, Edge, Brave, Arc) is the first target. A Firefox build script exists (`npm run build:extension:firefox`) but is untested; Safari is unsupported.
- **BYOK AI** was tested with a mocked provider response, not a live paid API key; live use requires an OpenAI-compatible endpoint that allows browser (CORS) requests.
- **Not in scope for v0.1**: likes/following/lists sync, bulk destructive actions (unfollow, delete tweets, unlike), media file downloads, scheduled sync, cloud/multi-device sync, mobile apps.

---

## Architecture

```mermaid
flowchart LR
  X["x.com/i/bookmarks (signed-in tab)"] --> EXT["Browser extension (MV3)"]
  EXT --> EDB[("Extension IndexedDB")]
  EDB --> JSON["Export .nestmark.json"]
  JSON --> WS["Static website /app"]
  WS --> WDB[("Browser IndexedDB")]
  WS --> WK["Web Worker search index (MiniSearch)"]
  WS --> OUT["Export JSON / Markdown / CSV"]
  WS -. "optional, BYOK" .-> AI["Your OpenAI-compatible provider"]
```

- **Extension is thin**: capture + local staging + export. It has no server and no remote code.
- **Workspace is the product UI**: all search, organization, export and AI calls happen in the browser tab.
- **Shared archive format** (`@nestmark/core`) keeps the two sides independent and makes backups portable.

### Extension permissions

- `storage`, `unlimitedStorage` — popup settings and IndexedDB quota for local bookmarks.
- Host permission `https://x.com/*` — inject the capture script on X and read the rendered bookmarks timeline.
- No `declarativeNetRequest`, no `<all_urls>`, no remote scripts, no analytics.

The extension only runs when you click **Sync** in the popup. It scrolls the timeline like a user, waits between steps, and never performs write actions on X (no deleting, liking, following or unfollowing).

---

## Quick start

Requirements: Node.js 22+ (developed on 22.18) and npm 10+.

```bash
npm install
npm run dev:web        # http://127.0.0.1:5173
npm run build:extension
```

### 1. Try the workspace

Open `http://127.0.0.1:5173/app` (or click **Open local workspace** on the landing page) and choose **Load sample bookmarks**. Try searching for `search`, `书签`, or opening a folder.

### 2. Load the extension (Chrome / Edge)

1. Run `npm run build:extension`. The unpacked build is written to `apps/extension/.output/chrome-mv3`.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Choose **Load unpacked** and select `apps/extension/.output/chrome-mv3`.
4. Open `x.com/i/bookmarks` while signed in.
5. Click the Nestmark toolbar icon and press **Sync X bookmarks**. Keep the tab open; the popup shows progress and stops when the timeline stops growing.
6. Press **Export JSON** in the popup. The file downloads to your Downloads folder.

### 3. Import into the workspace

- Open `/app`, click **Import**, or drag the exported `.json` file anywhere onto the workspace.
- Confirm the preview and import. The file is parsed and stored locally in this browser's IndexedDB.
- In the popup's **Settings**, set **Workspace URL** to your deployed `/app` URL when you publish the site (default is `http://localhost:5173/app`).

All local data can be removed with **Clear local library** in the workspace or in the extension popup.

---

## Archive format

A `.nestmark.json` file is a versioned, plain JSON document:

```json
{
  "schemaVersion": 1,
  "generator": "nestmark-extension/0.1.0",
  "exportedAt": "2026-12-23T03:15:46.000Z",
  "source": "extension",
  "items": [
    {
      "id": "9100000000000000001",
      "url": "https://x.com/fake_maya/status/9100000000000000001",
      "author": { "handle": "fake_maya", "name": "Fake Maya" },
      "text": "A saved post about local-first archives…",
      "createdAt": "2026-12-18T09:20:00.000Z",
      "capturedAt": "2026-12-23T03:15:40.000Z",
      "media": [],
      "metrics": { "replies": 3, "likes": 12, "bookmarks": 4 },
      "folder": "Engineering",
      "tags": ["local-first"],
      "source": "bookmarks"
    }
  ],
  "meta": { "syncedAt": "2026-12-23T03:15:46.000Z" }
}
```

The workspace also accepts a bare JSON array of items or newline-delimited JSON (NDJSON). Every imported URL is restricted to `http(s)`, and invalid items are skipped with a warning in the import preview.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev:web` | Vite dev server for landing page + `/app` workspace (`127.0.0.1:5173`) |
| `npm run build:web` | Type-check and build the static website into `apps/web/dist` |
| `npm run dev:extension` | WXT dev mode for the extension |
| `npm run build:extension` | Build Chromium MV3 extension into `apps/extension/.output/chrome-mv3` |
| `npm run build:extension:firefox` | Build Firefox MV3 variant (untested) |
| `npm run build` | Build website and extension |
| `npm test` | Run Vitest unit tests across core, extension parser and web workspace |
| `npm run typecheck` | Type-check all workspaces |
| `npm run smoke:extension` | End-to-end extension test in Microsoft Edge against a simulated X bookmarks timeline |

`smoke:extension` requires Microsoft Edge at the default Windows path (override with `BROWSER_PATH`) and a fresh `npm run build:extension`. It opens a browser, loads the real unpacked extension, syncs a fake X timeline, verifies IndexedDB counts, downloads and parses the exported JSON, then clears the library.

---

## Project structure

```text
apps/
  extension/               Manifest V3 extension (WXT + TypeScript)
    entrypoints/background.ts   Sync state machine, message routing, IndexedDB writes
    entrypoints/content.ts      Auto-scroll capture on x.com/i/bookmarks
    entrypoints/popup/          Popup UI (vanilla TypeScript)
    lib/x-parser.ts             DOM → ArchiveItem parser (tested with happy-dom)
    lib/db.ts                   Extension IndexedDB (idb)
  web/                     Static site + local workspace (React + Vite)
    src/landing/                Marketing page
    src/workspace/              /app workspace: DB, search worker, AI, virtualized feed
    src/components/             Shared Logo and Modal
packages/
  core/                    Shared schema, validation, merge, exports, demo data
scripts/
  generate-icons.mjs       Generates extension PNG icons and web favicon
  smoke-extension.mjs      Playwright-driven extension smoke test
```

---

## Performance notes

- **Search off the UI thread**: MiniSearch runs in a dedicated Web Worker. Imports/edits send deltas; the worker returns only IDs, and the UI fetches only the visible/loaded page of items from IndexedDB.
- **Virtualized feed**: only the visible rows (plus overscan) are mounted; the scroll container sizes itself with a fixed row height. Tested with 5,036 items.
- **Chunked import**: IndexedDB writes happen in 400-item transactions with progress reporting; merging preserves local folders and tags.
- **Chinese + English tokenization**: NFKC normalization, thousand-separator cleanup, `Intl.Segmenter` for CJK words, prefix + fuzzy search.
- **Code splitting**: landing page JS is ~75 KB gzipped (React included); the workspace (~21 KB gzipped JS + worker + CSS) loads only on `/app`. No external fonts, analytics or UI frameworks.
- **Built-in BYOK AI**: capped at 30 bookmarks per run (text truncated to 700 characters each) to keep token cost and latency bounded.

---

## Privacy and security

- Bookmark data never touches a Nestmark server; there is no Nestmark server.
- The extension requests the minimum permissions needed to read the signed-in bookmarks page.
- The workspace stores the library in IndexedDB for the origin serving `/app`. Clearing site data or using **Clear local library** removes it.
- BYOK AI sends the selected bookmarks' id, author, truncated text and folder names directly from the browser to the provider you configure. The API key is stored in `localStorage` for that origin and can be cleared by emptying the field. Treat shared computers accordingly.
- See [PRIVACY.md](PRIVACY.md) for a standalone privacy policy suitable for store listings.

---

## Roadmap

1. **Cursor-based deep sync** for X bookmarks to go beyond the ~3,200 scroll cap, with fallback to the current DOM capture.
2. **Live X verification** and fixture updates when X changes selectors; keep the parser small and independently tested.
3. **Direct extension → workspace handoff** (encrypted local transfer or bridge) while keeping Export JSON as the durable fallback.
4. **More sync scopes**: likes, own posts, optional media file downloads.
5. **Firefox** build and store publishing; Chrome Web Store and Edge Add-ons listings.
6. **SEO content surface** on the static site: guides, honest comparisons, and client-side tools that work on exported archives.
7. **Optional paid conveniences** (e.g., encrypted multi-device sync) that never lock the local core.

---

## Contributing

Issues and pull requests are welcome. Please keep the local-first, no-backend guarantees intact, add tests for parser/exporter/search changes, and run `npm test`, `npm run typecheck`, and `npm run build` before opening a PR.

Nestmark is an independent implementation. Do not copy source code, copy, UI assets or trademarks from Twillot or X Corp.

## License

MIT — see [LICENSE](LICENSE).

Nestmark is not affiliated with X Corp. X is a trademark of X Corp. Use the extension responsibly and in accordance with X's terms and rate limits.
