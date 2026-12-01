import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Serves the experiment shop (shop/) on its own port, next to the demo shop (5174).
export default defineConfig({
  root: fileURLToPath(new URL('./shop', import.meta.url)),
  plugins: [react()],
  build: {
    outDir: fileURLToPath(new URL('./dist', import.meta.url)),
    emptyOutDir: true
  },
  server: {
    host: true,
    port: 5175,
    strictPort: true,
    watch: process.env.VITE_USE_POLLING === 'true' ? { usePolling: true, interval: 300 } : undefined
  },
  preview: { host: true, port: 5175, strictPort: true }
});
