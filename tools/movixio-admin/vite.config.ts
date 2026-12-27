import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

declare const process: { env: Record<string, string | undefined> };

// Built into dist/, which goes to the server's wwwroot/admin. The page's Content-Security-Policy (Modules/Admin/
// Controller.cs) allows only files of this server, so nothing may be inlined into index.html.
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  build: { target: 'es2020', modulePreload: { polyfill: false }, assetsInlineLimit: 0 },
  // npm run dev: the page from here, the data from a running server
  server: { proxy: { '/admin/api': process.env.SERVER ?? 'http://127.0.0.1:9118' } },
});
