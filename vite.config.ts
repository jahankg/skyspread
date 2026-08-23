/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // mirrors functions/api/history in dev so we don't need wrangler running
    proxy: {
      '/api/history': {
        target: 'https://sky.coflnet.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/history\/([^/]+)\/([^/]+)$/, '/api/bazaar/$1/history/$2'),
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
})
