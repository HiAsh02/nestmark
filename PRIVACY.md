# Nestmark Privacy Policy

Last updated: 2026-12-23

Nestmark is an open-source, local-first bookmark archive made of a browser extension and a static website workspace. This policy describes what data the software handles and where it goes.

## Summary

- **Nestmark does not operate a server and does not collect, receive, sell, or share your bookmark or media data.**
- Bookmark content, captured media URLs and downloads stay on your device. Media download files are saved by your browser's download manager directly from X's CDN.
- There is no account system, no analytics, no advertising SDK, and no remote code in the extension.

## Browser extension

The Nestmark extension reads the bookmarks timeline rendered on `x.com/i/bookmarks` in a tab where you are already signed in, only after you click **Sync** in the extension popup. It extracts the visible post text, author name/handle/avatar URL, timestamp, media URLs, link cards and engagement counts, then stores them in the extension's local IndexedDB.

While you use x.com, a passive page hook also observes X's own GraphQL responses and extracts media metadata (direct video variants, poster URLs, photo URLs, dimensions and duration). This is stored in a local media cache in the extension's IndexedDB and attached to matching library items. It does not make extra requests to X or block X's requests.

When you use the extension's **Media library** and choose to download media:

- The extension hands a direct media URL from the local cache (for example `video.twimg.com` or `pbs.twimg.com`) to the browser's download manager via the `downloads` permission.
- The browser downloads the file directly from X's CDN to your device. Download history is managed by your browser.
- If a post has no cached media, the extension may try X's public embed endpoint (`cdn.syndication.twimg.com`) using only the post id. X may reject this request (for example with HTTP 403 or 429); no Nestmark server is involved. If you open the post on X once instead, the passive hook captures its media locally.

The extension does not transmit your library or media cache to Nestmark or any third party. It does not perform write actions on X (it does not post, like, follow, unfollow, delete or send messages).

Permissions used: `storage`, `unlimitedStorage`, `downloads`, and host access to `https://x.com/*`, `https://pbs.twimg.com/*`, `https://video.twimg.com/*`, `https://cdn.syndication.twimg.com/*`.

Removing the extension or using **Clear local library** in the popup deletes its local bookmark library and media cache.

## Website workspace

The workspace at `/app` is a static, client-side application. When you import a Nestmark archive (or load the built-in sample), the file is parsed and stored in IndexedDB in your browser for that website's origin. Search indexing runs in a Web Worker on your device.

- Bookmark and media metadata are not uploaded to Nestmark or any third party.
- There are no analytics or tracking scripts.
- Clearing site data for the site or using **Clear local library** deletes the workspace's local library.

## Optional BYOK AI organization

If you choose to use **Organize with AI**, you provide an OpenAI-compatible API base URL, model name and API key. Those settings are stored in your browser's `localStorage`.

When you run the feature, the selected bookmarks' ids, authors, up to 700 characters of text each, and current folder names are sent **directly from your browser to the provider whose endpoint you configured**, using your own API key. Nestmark does not proxy or receive this request. The provider's own privacy policy and terms apply.

## Exports and media files

You can export your library as JSON, Markdown or CSV. Exported files and downloaded media are written to your device by your browser and are under your control. Sharing or publishing them is your choice and your responsibility.

## Children's privacy

Nestmark is not directed at children and does not knowingly collect personal information from anyone.

## Changes

Because the software does not collect data, this policy is expected to change only if a future optional feature involves a network service. Any such feature will be opt-in and documented here before release.

## Contact

Questions or concerns can be raised through the project's GitHub issue tracker: https://github.com/HiAsh02/nestmark/issues
