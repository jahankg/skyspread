import { useCallback, useEffect, useRef, useState } from 'react'
import { applyEvents, parseLog, type LogEvent } from '../lib/chatlog'
import type { Flip } from '../lib/journal'
import type { Product } from '../lib/types'

const SEEN_KEY = 'skyspread:chatlog:seen'
const MAX_SEEN = 5000
const WATCH_MS = 2000

export interface ActivityEntry {
  at: number
  text: string
  ok: boolean
}

/** Chrome/Edge only: lets the page re-read a file the user picked, which is what makes live watching possible. */
export const canWatch = typeof window !== 'undefined' && 'showOpenFilePicker' in window

interface FileHandle {
  getFile(): Promise<File>
}

function loadSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}

function saveSeen(seen: Set<string>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-MAX_SEEN)))
  } catch {
    // not fatal, worst case a re-import re-applies old lines and they get skipped as unmatched
  }
}

function describe(e: LogEvent): string {
  const ev = e.event
  return 'item' in ev
    ? `${ev.kind.replace('-', ' ')} · ${'qty' in ev ? `${ev.qty}x ` : ''}${ev.item}`
    : ev.kind.replace('-', ' ')
}

/**
 * Imports [Bazaar] chat lines from Minecraft's latest.log into the journal,
 * either once from a picked file or continuously by re-reading the file
 * every couple of seconds. Lines already applied are remembered so
 * re-importing the same log is harmless.
 */
export function useChatLog(opts: { flips: Flip[]; replaceAll: (f: Flip[]) => void; products: Product[]; tax: number }) {
  const latest = useRef(opts)
  latest.current = opts
  const [activity, setActivity] = useState<ActivityEntry[]>([])
  const [watching, setWatching] = useState<string | null>(null)
  const handle = useRef<FileHandle | null>(null)
  const lastModified = useRef(0)

  const ingest = useCallback((text: string, modified: number) => {
    const { flips, replaceAll, products, tax } = latest.current
    const byName = new Map(products.map((p) => [p.name.toLowerCase(), p]))
    const resolve = (name: string) => {
      const p = byName.get(name.toLowerCase())
      return p ? { id: p.id, name: p.name } : null
    }
    const seen = loadSeen()
    const result = applyEvents(flips, parseLog(text, modified), resolve, tax, seen)
    if (result.applied.length) replaceAll(result.flips)

    // unknown items might just mean item names hadn't loaded, so let those retry next time
    for (const e of result.applied) seen.add(e.key)
    for (const s of result.skipped) if (!s.reason.startsWith('unknown item')) seen.add(s.event.key)
    saveSeen(seen)

    const entries: ActivityEntry[] = [
      ...result.applied.map((e) => ({ at: e.at, text: describe(e), ok: true })),
      ...result.skipped.map((s) => ({ at: s.event.at, text: `${describe(s.event)}: ${s.reason}`, ok: false })),
    ]
    if (entries.length) setActivity((a) => [...entries.sort((x, y) => y.at - x.at), ...a].slice(0, 30))
    return result
  }, [])

  const importFile = useCallback(async (file: File) => ingest(await file.text(), file.lastModified), [ingest])

  const watch = useCallback(async () => {
    const picker = (window as unknown as { showOpenFilePicker: (o: object) => Promise<FileHandle[]> })
      .showOpenFilePicker
    try {
      const [h] = await picker({
        types: [{ description: 'Minecraft log', accept: { 'text/plain': ['.log', '.txt'] } }],
      })
      handle.current = h
      lastModified.current = 0
      setWatching((await h.getFile()).name)
    } catch {
      // picker cancelled
    }
  }, [])

  const stop = useCallback(() => {
    handle.current = null
    setWatching(null)
  }, [])

  useEffect(() => {
    if (!watching) return
    const id = setInterval(async () => {
      const h = handle.current
      if (!h) return
      try {
        const file = await h.getFile()
        if (file.lastModified === lastModified.current) return
        lastModified.current = file.lastModified
        ingest(await file.text(), file.lastModified)
      } catch {
        // the game rotates latest.log on restart; the handle goes stale and the user has to pick it again
        handle.current = null
        setWatching(null)
        setActivity((a) => [
          { at: Date.now(), text: 'Lost the log file (game restarted?). Pick it again.', ok: false },
          ...a,
        ])
      }
    }, WATCH_MS)
    return () => clearInterval(id)
  }, [watching, ingest])

  return { activity, watching, watch, stop, importFile, ingest }
}
