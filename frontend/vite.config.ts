import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { harness } from './harness.config.ts';

export default defineConfig({
  plugins: [react()],
  server: {
    host: harness.host,
    port: harness.ports.app,
    strictPort: true,
  },
  preview: {
    host: harness.host,
    port: harness.ports.preview,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    minify: 'esbuild',
    cssMinify: true,
    sourcemap: false,
  },
});
