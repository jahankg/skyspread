/**
 * skyspread-recorder: a Cron Worker that snapshots the bazaar every minute
 * into D1. The Pages site reads it back through /api/history.
 *
 * Deploy separately from the site: `npx wrangler deploy -c worker/wrangler.toml`
 */
import type { D1Database } from '../server/d1'
import { configFromEnv, recordOnce } from '../server/recorder'

export interface Env {
  DB: D1Database
  TRACK_TOP?: string
  TRACKED?: string
  RETENTION_DAYS?: string
}

interface ScheduledController {
  scheduledTime: number
}

export default {
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const res = await recordOnce(env.DB, configFromEnv({ ...env }), controller.scheduledTime)
    console.log(`recorded ${res.written} items${res.pruned ? ', pruned old rows' : ''}`)
  },

  /** GET / returns what's being recorded, handy for checking the cron is alive. */
  async fetch(_req: Request, env: Env): Promise<Response> {
    const { results } = await env.DB.prepare(
      'SELECT item, COUNT(*) AS rows, MAX(ts) AS last FROM ticks GROUP BY item ORDER BY last DESC, item',
    ).all<{ item: string; rows: number; last: number }>()
    return Response.json({
      items: results.length,
      lastTick: results[0] ? new Date(results[0].last * 1000).toISOString() : null,
      tracked: results,
    })
  },
}
