import { useCallback } from 'react'
import { useLocalStorage } from './useLocalStorage'
import { closeFlip, markBought, mergeJournals, openFlip, relist, type Flip } from '../lib/journal'

export const JOURNAL_KEY = 'skyspread:journal:v1'

/** The journal lives in localStorage, so export it every so often if you care about the history. */
export function useJournal() {
  const [flips, setFlips] = useLocalStorage<Flip[]>(JOURNAL_KEY, [])

  const update = useCallback(
    (id: string, fn: (f: Flip) => Flip) => setFlips((all) => all.map((f) => (f.id === id ? fn(f) : f))),
    [setFlips],
  )

  return {
    flips,
    add: useCallback((opts: Parameters<typeof openFlip>[0]) => setFlips((all) => [...all, openFlip(opts)]), [setFlips]),
    markBought: useCallback((id: string, listAt: number) => update(id, (f) => markBought(f, listAt)), [update]),
    relist: useCallback((id: string, price: number) => update(id, (f) => relist(f, price)), [update]),
    close: useCallback((id: string, soldAt: number) => update(id, (f) => closeFlip(f, soldAt)), [update]),
    remove: useCallback((id: string) => setFlips((all) => all.filter((f) => f.id !== id)), [setFlips]),
    importFlips: useCallback((incoming: Flip[]) => setFlips((all) => mergeJournals(all, incoming)), [setFlips]),
    /** Replaces the whole journal, for bulk updates like the chat log import. */
    replaceAll: useCallback((next: Flip[]) => setFlips(next), [setFlips]),
  }
}

export type Journal = ReturnType<typeof useJournal>
