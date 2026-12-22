import {resolve} from 'node:path';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import blog from './plugins/blog.js';

export default defineConfig({
  plugins: [react(), blog()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        photography: resolve(import.meta.dirname, 'photography/index.html'),
        projects: resolve(import.meta.dirname, 'projects/index.html'),
        homelab: resolve(import.meta.dirname, 'homelab/index.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
        notFound: resolve(import.meta.dirname, '404.html')
      }
    }
  }
});
