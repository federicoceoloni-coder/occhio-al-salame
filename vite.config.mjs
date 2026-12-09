import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './', // percorsi relativi: funziona sotto qualsiasi sottocartella di GitHub Pages
  build: {
    target: ['es2018', 'safari12'],
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin.html')
      }
    }
  }
});
