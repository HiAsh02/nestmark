<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

<h1 align="center"><img src="https://hiash02.github.io/nestmark/favicon.svg" width="34" height="34" alt=""> Nestmark</h1>

<p align="center">
  <strong>Find the X post you saved months ago.</strong><br>
  Keep a searchable copy of your bookmarks in your browser. No Nestmark account or server required.
</p>

<p align="center">
  <a href="https://hiash02.github.io/nestmark/#sample"><strong>Try the demo</strong></a> ·
  <a href="#install">Install</a> ·
  <a href="https://hiash02.github.io/nestmark/app/">Web workspace</a> ·
  <a href="PRIVACY.md">Privacy</a>
</p>

[![Nestmark workspace](https://hiash02.github.io/nestmark/readme/workspace.jpg)](apps/web/public/readme/workspace.jpg)

<p align="center"><a href="https://hiash02.github.io/nestmark/readme/workspace.jpg">View full-size screenshot</a></p>

**Try it without signing in.** In the [sample library](https://hiash02.github.io/nestmark/#sample) below the cover illustration, search for `privacy` or `书签` and open a result. The demo leaves your own library untouched.

## What you can do

- **Find a post from a few words.** Search saved text, authors and tags in English or Chinese. Filter by folder or show only posts with media.
- **Read without losing your place.** Keep the results beside the post, zoom in on photos and open the original on X when you need more context.
- **Organize as you go.** File posts by hand or review folder suggestions from an AI provider you choose. You decide which changes to apply.
- **Take a collection with you.** Export the current results or the whole library. Use Markdown for notes, CSV for a spreadsheet and JSON for a restorable backup.

## Install

Build the **Chrome or Edge** extension from source with **Node.js 22+** and **npm 10+**.

```bash
git clone https://github.com/HiAsh02/nestmark.git
cd nestmark
npm ci
npm run build:extension
```

1. Open `chrome://extensions` or `edge://extensions`, turn on **Developer mode** and choose **Load unpacked**. Select `apps/extension/.output/chrome-mv3` inside the repository.
2. Sign in to X and open [Bookmarks](https://x.com/i/bookmarks). If X opens History, select **Bookmarks**. Click **Sync X bookmarks** in Nestmark and keep the tab on that page.
3. Click **Open workspace** in the extension. The built-in reader opens your synced bookmarks directly and refreshes after each scan.

<details>
<summary><strong>See the extension and export menu</strong></summary>

<p align="center">
  <a href="apps/web/public/readme/extension.png"><img src="https://hiash02.github.io/nestmark/readme/extension.png" width="380" alt="Extension popup"></a><br>
  <a href="https://hiash02.github.io/nestmark/readme/extension.png">Extension popup · Full size</a>
</p>

<p align="center">
  <a href="apps/web/public/readme/export.png"><img src="https://hiash02.github.io/nestmark/readme/export.png" width="560" alt="Export menu"></a><br>
  <a href="https://hiash02.github.io/nestmark/readme/export.png">Export menu · Full size</a>
</p>

</details>

## What gets saved?

**Posts and articles.** Nestmark saves what X displays as it scrolls through Bookmarks. Older or unavailable posts can be missing. For X Articles, the archive includes the visible title and excerpt. Open the original for the full article.

**Photos, videos and GIFs.** Backups contain media links. To keep the files, open **Media library**, select posts and click **Download selected**. X serves GIFs as silent MP4s. If a file is missing, open the post on X and try **Retry**.

**Moving to another browser?** Choose **Export JSON** before switching devices, clearing data or uninstalling. Use **Restore** in the extension or **Import** in the [web workspace](https://hiash02.github.io/nestmark/app/). The website keeps a separate copy on each browser.

## Privacy

Your archive and search index stay in your browser. Nestmark has no analytics and never changes bookmarks on X.

- The extension loads images from X by default. Turn off **Show X images** in workspace settings to stop these requests. The website starts with remote images off.
- **Organize with AI** is optional. Each run sends IDs, handles, text excerpts and folder information for up to 30 posts directly to your provider. Saving an API key is optional.

See the [privacy policy](PRIVACY.md) and [extension permissions](docs/development.md#permissions).

## Inside the repository

| Where to look | What it does |
| --- | --- |
| [Extension](apps/extension) | A Manifest V3 extension built with WXT and TypeScript captures posts and manages media downloads. |
| [Reader](apps/web/src/workspace) | The extension and website share a React reader. A Web Worker runs local search with MiniSearch and Chinese word segmentation. |
| [Archive](packages/core/src) | A shared schema keeps post IDs, folder choices and media links intact across imports and exports. |

[Developer guide](docs/development.md) · [Design notes](DESIGN.md) · [Report a bug](https://github.com/HiAsh02/nestmark/issues) · [MIT license](LICENSE)

Nestmark is independent of X Corp. Only download media you have the right to save.
