import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages project sites are served from /<repo>/. Production builds and
  // previews use /nestmark/, while local dev keeps the root so localhost:5173
  // URLs continue to work.
  base: command === 'build' || isPreview ? '/nestmark/' : '/',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
  },
  worker: {
    format: 'es',
  },
}));
