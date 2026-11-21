import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import { harness } from './harness.config.ts';

const apiProxy: Record<string, ProxyOptions> = {
  '/api': {
    target: 'http://127.0.0.1:8001',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ''),
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    host: harness.host,
    port: harness.ports.app,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    host: harness.host,
    port: harness.ports.preview,
    strictPort: true,
    proxy: apiProxy,
  },
  build: {
    target: 'es2022',
    minify: 'esbuild',
    cssMinify: true,
    sourcemap: false,
  },
});
