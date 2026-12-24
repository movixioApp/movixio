import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// One self-contained IIFE for Lampa's plugin loader: React is bundled in and the CSS is injected at runtime
// (imported with ?inline), so the plugin is a single URL in the init.conf plugin list.
export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    // ES2015: LG webOS 4 (Chrome 53) reads no async functions; what a browser lacks besides the syntax is guarded where
    // it is used
    target: 'es2015',
    outDir: 'dist',
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: {
      entry: 'src/main.tsx',
      formats: ['iife'],
      name: 'LampacPlayerUI',
      fileName: () => 'player-ui.js',
    },
  },
});
