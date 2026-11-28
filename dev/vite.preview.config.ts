import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const shim = fileURLToPath(new URL('./tauri-shim.ts', import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [react()],
  clearScreen: false,
  resolve: {
    alias: [
      { find: /^@tauri-apps\/api\/core$/, replacement: shim },
      { find: /^@tauri-apps\/api\/event$/, replacement: shim },
    ],
  },
  server: { port: 5175, strictPort: true, open: '/dev/preview.html' },
  build: {
    outDir: fileURLToPath(new URL('../.preview', import.meta.url)),
    emptyOutDir: true,
  },
});
