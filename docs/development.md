[← Nestmark](../README.md) · **English** · [简体中文](development.zh-CN.md)

# Developer guide

Nestmark ships a desktop extension and a static website. They share a [React workspace](../apps/web/src/workspace) and [archive format](../packages/core/src). Each runs under its own browser origin. A second installation, browser profile or website cannot read the extension’s library.

[Local setup](#local-setup) · [Architecture](#architecture) · [Permissions](#permissions) · [Archive format](#archive-format) · [Testing](#testing) · [Deployment](#deployment)

## Local setup

Use Node.js 22+ and npm 10+. Run these commands from the repository root.

```bash
npm ci
npm run build:extension
npm run dev:web
```

Load `apps/extension/.output/chrome-mv3` as an unpacked extension using the [installation steps](../README.md#install). The website runs at [127.0.0.1:5173](http://127.0.0.1:5173/) with the workspace at [`/app`](http://127.0.0.1:5173/app). Use the sample library for development. A build in a new directory can have a different extension ID. Back up your library with **Export JSON** before replacing an installation.

| Command | Purpose |
| --- | --- |
| `npm run dev:extension` | Start WXT in development mode. |
| `npm run build:web` | Build the static website in `apps/web/dist`. |
| `npm run build:extension` | Prepare WXT and build the Chromium Manifest V3 extension. |
| `npm run build:extension:firefox` | Build the experimental Firefox MV2 variant. Runtime support remains unverified. |
| `npm run build` | Build the website and Chromium extension. |

## Architecture

```mermaid
flowchart TD
  X["X Bookmarks"] --> Sync["Extension sync"]
  Sync --> DB[("Extension IndexedDB")]
  DB <--> Reader["Built-in workspace"]
  DB --> Media["Media library"]
  Media --> Download["Browser downloads from X"]
  Reader --> File["JSON backup"]
  File --> Web["Web workspace"]
  Web <--> Site[("Website IndexedDB")]
```

### Capture and media

- [Content script](../apps/extension/entrypoints/content.ts) starts the scan on a user request. [Route checks](../apps/extension/lib/x-routes.ts) accept Bookmarks and the Bookmarks tab in History. The [DOM parser](../apps/extension/lib/x-parser.ts) reads the visible text, article preview, author, links, media and metrics. Leaving the timeline interrupts the scan. A stalled timeline cannot prove complete coverage.
- [Media hook](../apps/extension/entrypoints/x-hook.content.ts) observes selected responses that X already loads on Bookmarks and post pages. This can happen outside sync. The [background worker](../apps/extension/entrypoints/background.ts) persists media metadata only for saved posts. It can try X’s public embed endpoint with a post ID when a download has no usable link.
- [Media selection](../apps/extension/lib/x-media.ts) prefers original photos and the highest-bitrate MP4. X GIFs remain silent MP4s. The [queue](../apps/extension/entrypoints/media/main.ts) processes two posts at once and hands URLs to the browser download manager. Look under `Downloads/nestmark/<handle>/`. HLS-only streams, live broadcasts, Spaces and some embedded cards lack supported downloads.
- If a link is missing, open the post on X in the same browser and retry in **Media library**. Closing the X tab discards the temporary page buffer. Saved metadata remains in the extension.

### Storage and reading

- The [packaged entry point](../apps/extension/entrypoints/workspace/main.tsx) uses the [extension database](../apps/extension/lib/db.ts) for reading, searching, restoring and editing. The popup clears bookmarks, sync history and cached media. A local broadcast refreshes open workspaces after sync without sending bookmark contents.
- The [website](../apps/web/src/workspace/db.ts) keeps a separate IndexedDB library. Importing real bookmarks replaces built-in samples in the same transaction. **Clear web workspace** only clears the website library. Neither clear action removes downloaded files or modifies X.
- A [Web Worker](../apps/web/src/workspace/search.worker.ts) indexes saved text, handles, author names and tags with MiniSearch. It uses Unicode normalization and `Intl.Segmenter` for Chinese. The [reader](../apps/web/src/workspace/BookmarkFeed.tsx) requests rows by ID, renders a window of results and keeps the selected post at its natural height. Export can include every match, even rows outside the viewport.
- [Optional AI organization](../apps/web/src/workspace/ai.ts) uses an OpenAI-compatible provider that accepts browser requests. Its scope is independent of search filters. Each request covers up to 30 posts and 700 characters per post. Review assignments before applying them. **Forget AI settings & key** removes saved provider settings.

## Permissions

The [extension configuration](../apps/extension/wxt.config.ts) lists the permissions in the build. See the [privacy policy](../PRIVACY.md) for the complete data flow.

| Permission or host | Use |
| --- | --- |
| `storage`, `unlimitedStorage` | Store preferences and allow the local library and media cache to grow. |
| `downloads` | Send selected media to the browser download manager. |
| `x.com` | Run capture and media scripts on X. |
| `pbs.twimg.com`, `video.twimg.com` | Load X images and video and download media. |
| `cdn.syndication.twimg.com` | Try the public embed service for missing media links. |

## Archive format

A `.nestmark.json` backup uses [schema v1](../packages/core/src/types.ts). Post IDs are strings. Article previews may include an `articleTitle` that also appears in `text`. The backup contains URLs and metadata. Save media files separately.

<details>
<summary>Example archive with MP4 variants</summary>

```json
{
  "schemaVersion": 1,
  "generator": "nestmark-extension/0.2.0",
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

</details>

[Import and merge code](../packages/core/src/archive.ts) also accepts an array of items or newline-delimited JSON. It restricts imported URLs to HTTP(S) and reports invalid entries. A repeat import preserves local folder choices, including a deliberate move to Unsorted, merges tags and keeps richer media variants.

## Testing

```bash
npm test
npm run typecheck
npm run build
npm run smoke:web
npm run smoke:extension
```

- [Web smoke test](../scripts/smoke-web.mjs) checks search, mobile navigation, folders, file import and filtered export. Install a Playwright browser with `npx playwright-core install chromium` or set `BROWSER_PATH`. Set `ENGINE` to `chromium` (default), `firefox` or `webkit` with the matching browser.
- [Extension smoke test](../scripts/smoke-extension.mjs) expects Edge at its default Windows path unless `BROWSER_PATH` points to a compatible browser that loads unpacked extensions. Fixtures exercise sync, the bundled reader, Chinese search, media capture and downloads, JSON export and clearing the library. A fixture cannot verify a live X account.

## Deployment

The [Pages workflow](../.github/workflows/deploy-pages.yml) builds the website on relevant pushes to `main` or manual dispatch. Documentation changes alone do not trigger it. In repository settings choose GitHub Actions as the Pages source.

[Vite](../apps/web/vite.config.ts) builds for `/nestmark/`. The [post-build script](../scripts/prepare-pages.mjs) writes the direct workspace entry at `app/index.html`, a fallback page, sitemap and `.nojekyll`. After `npm run build:web`, run `npm run preview -w @nestmark/web` and visit [the local preview](http://127.0.0.1:4173/nestmark/).

For another hostname or repository path, update Vite, the post-build script, [metadata](../apps/web/index.html), [robots.txt](../apps/web/public/robots.txt), [landing page links](../apps/web/src/landing/Landing.tsx) and the [optional website URL](../apps/extension/entrypoints/popup/main.ts).

## Roadmap

These are open ideas, with no release dates.

- Check sync coverage on long timelines and keep fixtures current as X changes. Explore additional sources such as likes and your own posts.
- Improve article previews and offline media access. A quality picker, media from cards, Spaces support and optional local conversion would need separate testing.
- Verify Firefox, prepare browser store listings and publish guides for working with exported archives.
- Evaluate optional encrypted sync between devices while keeping the local library usable on its own.

### Why downloads go straight to the browser

The original design review compared cobalt, Twivido, Media Harvest, yt-dlp and gallery-dl. Nestmark hands native media URLs to the browser so large files stay out of extension memory. Server-side conversion would require an operator to handle media. A local converter would add a separate processing step and increase the download size of the extension.

## Contributing

Open an [issue](https://github.com/HiAsh02/nestmark/issues) with steps to reproduce and a minimal, fictional example. Keep private exports, account details and API keys out of reports. Preserve local storage and explicit network choices. Add regression tests for capture, search, media or archive changes and run the relevant checks above.

Use original code and assets. See the [design notes](../DESIGN.md) and [MIT license](../LICENSE). Keep the English and Chinese README files in sync when a user-facing workflow changes.
