import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';

import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte(), tailwindcss()],
  server: {
    proxy: {
      '/user': { target: 'http://localhost:3000', changeOrigin: true },
      '/devices': { target: 'http://localhost:3000', changeOrigin: true },
      '/areas': { target: 'http://localhost:3000', changeOrigin: true },
      '/alerts': { target: 'http://localhost:3000', changeOrigin: true },
      '/settings': { target: 'http://localhost:3000', changeOrigin: true },
      '/test': { target: 'http://localhost:3000', changeOrigin: true },
    },
  },
})
