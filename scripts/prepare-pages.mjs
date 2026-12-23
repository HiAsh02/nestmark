import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'apps/web/dist');
const SITE_URL = 'https://hiash02.github.io/nestmark/';

const indexFile = join(DIST, 'index.html');
if (!existsSync(indexFile)) {
  throw new Error('apps/web/dist/index.html is missing. Run vite build first.');
}

const html = readFileSync(indexFile, 'utf8');

// GitHub Pages serves /app as a real directory index with HTTP 200 instead of
// relying on a 404 rewrite. Assets stay absolute under /nestmark/.
mkdirSync(join(DIST, 'app'), { recursive: true });
writeFileSync(join(DIST, 'app/index.html'), html);

// Client-side routing fallback for unknown paths inside the SPA.
copyFileSync(indexFile, join(DIST, '404.html'));

// Disable Jekyll processing (keeps _redirects and hashed assets untouched).
writeFileSync(join(DIST, '.nojekyll'), '');

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE_URL}</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${SITE_URL}app</loc>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
</urlset>
`;
writeFileSync(join(DIST, 'sitemap.xml'), sitemap);

console.log('Prepared GitHub Pages output: app/index.html, 404.html, .nojekyll, sitemap.xml');
