import { useEffect, useRef, useState } from 'react'
import { BEAT_MEMORY_S, recordSnapshot, type BeatLog } from '../lib/undercuts'
import type { BazaarSnapshot } from '../lib/types'

// v2 added jumped-ahead units; v1 logs are dropped rather than read with them missing
const KEY = 'skyspread:beats:v2'
const SAVE_EVERY_MS = 60_000

interface Saved {
  savedAt: number
  log: BeatLog
}

/**
 * Loads a saved log, fading it by however long the page was closed, so a
 * reload carries on from where it was instead of waiting ten minutes to
 * trust any rate again.
 */
export function restore(raw: string | null, now: number): BeatLog {
  if (!raw) return {}
  try {
    const { savedAt, log } = JSON.parse(raw) as Saved
    const decay = Math.exp(-Math.max(0, now - savedAt) / 1000 / BEAT_MEMORY_S)
    const out: BeatLog = {}
    for (const [id, s] of Object.entries(log))
      out[id] = {
        bidBeats: s.bidBeats * decay,
        askBeats: s.askBeats * decay,
        bidUnits: s.bidUnits * decay,
        askUnits: s.askUnits * decay,
        seconds: s.seconds * decay,
      }
    return out
  } catch {
    return {}
  }
}

/**
 * Watches every bazaar snapshot the app receives and keeps a rolling count
 * of how often each item's best bid and best ask get beaten. See
 * lib/undercuts for how a beat is detected.
 */
export function useBeatLog(snapshot: BazaarSnapshot | null): BeatLog {
  const [log, setLog] = useState<BeatLog>(() => {
    try {
      return restore(localStorage.getItem(KEY), Date.now())
    } catch {
      return {}
    }
  })
  const prev = useRef<BazaarSnapshot | null>(null)
  const lastSave = useRef(0)

  useEffect(() => {
    if (!snapshot || snapshot === prev.current) return
    const before = prev.current
    prev.current = snapshot
    if (!before || before.updatedAt === snapshot.updatedAt) return
    setLog((l) => recordSnapshot(l, before, snapshot))
  }, [snapshot])

  useEffect(() => {
    if (Date.now() - lastSave.current < SAVE_EVERY_MS || !Object.keys(log).length) return
    lastSave.current = Date.now()
    try {
      localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), log } satisfies Saved))
    } catch {
      // storage full or blocked, the log still works for this session
    }
  }, [log])

  return log
}
