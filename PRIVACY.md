# Nestmark Privacy Policy

Last updated: 2026-12-23

Nestmark is an open-source, local-first bookmark archive made of a browser extension and a static website workspace. This policy describes what data the software handles and where it goes.

## Summary

- **Nestmark does not operate a server and does not collect, receive, sell, or share your bookmark data.**
- Bookmark content stays in your browser (extension storage and IndexedDB) and in files you explicitly export.
- There is no account system, no analytics, no advertising SDK, and no remote code in the extension.

## Browser extension

The Nestmark extension reads the bookmarks timeline rendered on `x.com/i/bookmarks` in a tab where you are already signed in, only after you click **Sync** in the extension popup. It extracts the visible post text, author name/handle/avatar URL, timestamp, media URLs, link cards and engagement counts, then stores them in the extension's local IndexedDB.

- Data is stored locally on your device.
- Data is not transmitted to Nestmark or any third party by the extension.
- The extension does not perform write actions on X (it does not post, like, follow, unfollow, delete or send messages).
- Permissions used: `storage`, `unlimitedStorage`, and host access to `https://x.com/*`.
- Removing the extension or using **Clear local library** in the popup deletes its local bookmark data.

## Website workspace

The workspace at `/app` is a static, client-side application. When you import a Nestmark archive (or load the built-in sample), the file is parsed and stored in IndexedDB in your browser for that website's origin. Search indexing runs in a Web Worker on your device.

- Bookmark content is not uploaded to Nestmark or any third party.
- There are no analytics or tracking scripts.
- Clearing site data for the site or using **Clear local library** deletes the workspace's local library.

## Optional BYOK AI organization

If you choose to use **Organize with AI**, you provide an OpenAI-compatible API base URL, model name and API key. Those settings are stored in your browser's `localStorage`.

When you run the feature, the selected bookmarks' ids, authors, up to 700 characters of text each, and current folder names are sent **directly from your browser to the provider whose endpoint you configured**, using your own API key. Nestmark does not proxy or receive this request. The provider's own privacy policy and terms apply.

## Exports

You can export your library as JSON, Markdown or CSV. Exported files are written to your device by your browser and are under your control. Importing or sharing them is your choice.

## Children's privacy

Nestmark is not directed at children and does not knowingly collect personal information from anyone.

## Changes

Because the software does not collect data, this policy is expected to change only if a future optional feature involves a network service. Any such feature will be opt-in and documented here before release.

## Contact

Questions or concerns can be raised through the project's GitHub issue tracker: https://github.com/HiAsh02/nestmark/issues
