import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: { host: '127.0.0.1', port: 4701, proxy: { '/api': 'http://127.0.0.1:4700', '/auth': 'http://127.0.0.1:4700', '/live': { target: 'ws://127.0.0.1:4700', ws: true } } },
});
