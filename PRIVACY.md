# Nestmark Privacy Policy

Last updated: 2026-12-26

Nestmark is an open-source, local-first bookmark archive made of a browser extension with a built-in workspace and an optional static website. This policy describes what data the software handles and where it goes.

## Summary

- **Nestmark does not operate a server and does not collect, receive, sell, or share your bookmark or media data.**
- Your browser stores the archive locally. Downloads and media lookups contact X. Optional remote images contact image hosts. Optional AI organization shares selected data with your provider.
- There is no account system, no analytics, no advertising SDK, and no remote code in the extension.

## Browser extension

The Nestmark extension reads the bookmarks timeline rendered on `x.com/i/bookmarks` or the selected Bookmarks tab at `x.com/i/history` in a tab where you are already signed in, only after you click **Sync** in the extension popup. It extracts the visible post text, article titles and excerpts, author name/handle/avatar URL, timestamp, media URLs, link cards and engagement counts, then stores them in the extension's local IndexedDB.

**Open workspace** reads the extension's existing IndexedDB library in a packaged page. An open reader receives a local refresh notification when a scan finishes. The notification contains no bookmarks. Folder changes, restored backups and removals in this page affect the extension library. They do not change X or the separate website.

The built-in reader displays avatars and previews from `pbs.twimg.com` by default. These requests expose your IP address and the requested file to X. Turn off **Show X images** in workspace settings to disable them. Video playback uses X's video server. No image or video is included in a JSON backup.

On X Bookmarks and post detail pages, a passive hook observes selected media responses, even outside a sync. It holds recent URLs, dimensions, durations and video variants in a bounded page buffer. Only media for saved bookmarks is persisted to IndexedDB. Search and user timelines are excluded. Reload or close X tabs to discard their page buffers. The hook makes no additional requests.

When you use the extension's **Media library** and choose to download media:

- The extension hands a direct media URL from the local cache (for example `video.twimg.com` or `pbs.twimg.com`) to the browser's download manager via the `downloads` permission.
- The browser downloads the file directly from X's CDN to your device. Download history is managed by your browser.
- If a requested media type has no usable local link, the extension may try X's public embed endpoint (`cdn.syndication.twimg.com`) using only the post id. X may reject this request (for example with HTTP 403 or 429); no Nestmark server is involved. If you open the post on X once instead, the passive hook captures its media locally.

The extension does not upload your archive to Nestmark. It does not perform write actions on X (it does not post, like, follow, unfollow, delete or send messages).

Permissions used: `storage`, `unlimitedStorage`, `downloads`, and host access to `https://x.com/*`, `https://pbs.twimg.com/*`, `https://video.twimg.com/*`, `https://cdn.syndication.twimg.com/*`.

Removing the extension or using **Clear local library** in the popup deletes its local bookmark library, sync history and media cache, including any legacy entries. The popup keeps the configured workspace URL. Downloaded files and the web workspace are separate.

## Website workspace

The workspace at `/app` is a static, client-side application. When you import a Nestmark archive (or load the built-in sample), the file is parsed and stored in IndexedDB in your browser for that website's origin. Search indexing runs in a Web Worker on your device.

- Import and search run locally. **Load remote images** is off by default. Enabling it loads avatars and previews from the URLs in the archive, revealing your network address and the requested URLs to those hosts. Opening an external link also contacts its host.
- A localStorage change token lets other workspace tabs refresh after an edit. It contains no bookmark data.
- There are no analytics or tracking scripts.
- **Clear web workspace** deletes bookmarks for this site. It leaves preferences, AI settings, downloaded files and extension data intact.

## Optional BYOK AI organization

If you choose to use **Organize with AI**, you provide an OpenAI-compatible API base URL, model name and API key. Starting a request saves the endpoint and model to `localStorage`. Key storage is opt-in. Remembered keys, including those from earlier versions, are readable by scripts on the same origin. Use **Forget AI settings & key** even when the workspace is empty to erase these settings. Closing a form without running it discards unsent edits.

When you run the feature, up to 30 bookmarks are selected across the library according to the AI scope, independent of search filters. Their IDs, handles, up to 700 characters of text each, current folders and, if explicitly selected, up to 40 existing folder names are sent **directly from your browser to the provider whose endpoint you configured**, using your own API key. Nestmark does not proxy or receive this request. The provider's own privacy policy and terms apply. You can review changes before applying them. Cancelling cannot recall data already sent.

## Exports and media files

You can export your library as JSON, Markdown or CSV. Exported files and downloaded media are written to your device by your browser and are under your control. Sharing or publishing them is your choice and your responsibility.

## Children's privacy

Nestmark is not directed at children and does not knowingly collect personal information from anyone.

## Changes

Because the software does not collect data, this policy is expected to change only if a future optional feature involves a network service. Any such feature will be opt-in and documented here before release.

## Contact

Questions or concerns can be raised through the project's GitHub issue tracker: https://github.com/HiAsh02/nestmark/issues
