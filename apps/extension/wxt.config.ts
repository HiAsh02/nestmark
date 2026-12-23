import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'Nestmark — X Bookmark Archive',
    short_name: 'Nestmark',
    description:
      'Save, search and export your X bookmarks locally. Open source, no account, no server.',
    version: '0.1.0',
    permissions: ['storage', 'unlimitedStorage', 'downloads'],
    host_permissions: [
      'https://x.com/*',
      'https://pbs.twimg.com/*',
      'https://video.twimg.com/*',
      'https://cdn.syndication.twimg.com/*',
    ],
  },
});
