import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// One self-contained IIFE that movixio-ui loads on a computer (ASSETS + 'desk.js'): React and Motion bundled in, the
// CSS injected at runtime (imported with ?inline). It is written next to movixio-ui's fonts and pictures
// (../movixio-ui/dist/movixio-ui/), so it ships with that folder; the folder is not emptied (build.mjs owns it).
export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2017',
    outDir: '../movixio-ui/dist/movixio-ui',
    emptyOutDir: false,
    cssCodeSplit: false,
    reportCompressedSize: true,
    lib: {
      entry: 'src/main.tsx',
      formats: ['iife'],
      name: 'MovixioDesk',
      fileName: () => 'desk.js',
    },
  },
});
