/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * With ARCHIVE_DIR set (e.g. `ARCHIVE_DIR=.data npm run dev` after a few
 * `npm run collect`s), /api/history runs the real Pages Function against the
 * local archive instead of going straight to Coflnet.
 */
function localArchive(): Plugin {
  return {
    name: 'skyspread-local-archive',
    configureServer(server) {
      const dir = process.env.ARCHIVE_DIR
      if (!dir) return
      server.middlewares.use('/api/history', async (req, res, next) => {
        const m = req.url?.match(/^\/([^/?]+)\/([^/?]+)/)
        if (!m) return next()
        try {
          const fn = await server.ssrLoadModule('/functions/api/history/[item]/[range].ts')
          const { fsStore } = await server.ssrLoadModule('/collector/fsStore.ts')
          const store = fsStore(dir)
          const ARCHIVE = {
            get: async (k: string) => {
              const text = await store.get(k)
              return text === null ? null : { text: async () => text }
            },
          }
          const out: Response = await fn.onRequestGet({ params: { item: m[1], range: m[2] }, env: { ARCHIVE } })
          res.statusCode = out.status
          out.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(await out.text())
        } catch (e) {
          next(e)
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), localArchive()],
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
