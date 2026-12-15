import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const proxyConfig = {
  '/api/fal-sync': {
    target: 'https://fal.run',
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/api\/fal-sync/, ''),
  },
  '/api/fal': {
    target: 'https://queue.fal.run',
    changeOrigin: true,
    rewrite: (p: string) => p.replace(/^\/api\/fal/, ''),
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5190,
    proxy: proxyConfig,
  },
  preview: {
    port: 5190,
    proxy: proxyConfig,
  },
});
