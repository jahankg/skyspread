/**
 * CLI for the archive collector.
 *
 *   tsx collector/run.ts collect             snapshot the bazaar into this hour's shards
 *   tsx collector/run.ts compact [day]       roll a day (default: yesterday, UTC) into item rollups
 *
 * Storage comes from env: R2_ACCOUNT_ID / R2_ACCESS_KEY_ID /
 * R2_SECRET_ACCESS_KEY / R2_BUCKET for R2, or ARCHIVE_DIR for a local folder.
 * With neither set it prints a note and exits 0, so the scheduled workflow
 * doesn't fail on forks that haven't added secrets.
 */
import { pathToFileURL } from 'node:url'
import { collectOnce } from './collect'
import { compactDay } from './compact'
import { fsStore } from './fsStore'
import { dayOf } from './shards'
import { r2S3Store, type ObjectStore } from './store'

export function storeFromEnv(env: Record<string, string | undefined>): ObjectStore | null {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, ARCHIVE_DIR } = env
  if (R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET) {
    return r2S3Store({
      accountId: R2_ACCOUNT_ID,
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
      bucket: R2_BUCKET,
    })
  }
  if (ARCHIVE_DIR) return fsStore(ARCHIVE_DIR)
  return null
}

export async function main(
  args: string[],
  env: Record<string, string | undefined>,
  deps: { store?: ObjectStore | null; fetchFn?: typeof fetch; now?: number; log?: (s: string) => void } = {},
): Promise<number> {
  const log = deps.log ?? console.log
  const [task, day] = args
  const store = deps.store !== undefined ? deps.store : storeFromEnv(env)
  if (!store) {
    log('No archive configured (set the R2_* secrets or ARCHIVE_DIR). Skipping.')
    return 0
  }
  const now = deps.now ?? Date.now()

  if (task === 'collect') {
    const r = await collectOnce(store, deps.fetchFn)
    log(`collected ${r.items} items into ${r.files} shard files at ${new Date(r.ts * 1000).toISOString()}`)
    return 0
  }
  if (task === 'compact') {
    const target = day ?? dayOf(now / 1000 - 86_400)
    const r = await compactDay(store, target, now / 1000)
    log(`compacted ${target}: ${r.items} items from ${r.shardFiles} shard files`)
    return 0
  }
  log('usage: run.ts collect | compact [YYYY-MM-DD]')
  return 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2), process.env).then(
    (code) => process.exit(code),
    (e) => {
      console.error(e)
      process.exit(1)
    },
  )
}
