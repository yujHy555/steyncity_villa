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
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three-vendor';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react-vendor';
          if (id.includes('node_modules/lucide-react')) return 'icons-vendor';
        },
      },
    },
  },
  server: {
    port: 5190,
    proxy: proxyConfig,
  },
  preview: {
    port: 5190,
    proxy: proxyConfig,
  },
});
