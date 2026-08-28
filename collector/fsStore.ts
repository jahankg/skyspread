import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ObjectStore } from './store'

/**
 * Archive on local disk, same layout as the bucket. For trying the collector
 * without an R2 account: `ARCHIVE_DIR=.data npm run collect`.
 * Kept out of store.ts so the Pages Function bundle never pulls in node:fs.
 */
export function fsStore(root: string): ObjectStore {
  return {
    async get(key) {
      try {
        return await readFile(join(root, key), 'utf8')
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw e
      }
    },
    async put(key, body) {
      const path = join(root, key)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, body)
    },
  }
}
