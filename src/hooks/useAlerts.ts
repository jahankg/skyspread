import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { freshAlerts, marginAlerts, positionAlerts, type Alert } from '../lib/alerts'
import type { Flip } from '../lib/journal'
import { scoreProduct, type ScoreSettings } from '../lib/score'
import type { Product } from '../lib/types'
import { useLocalStorage } from './useLocalStorage'

export interface AlertSettings {
  /** browser notifications on top of the in-app toasts */
  desktop: boolean
  /** watchlist margin threshold, 0 = off */
  minMargin: number
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = { desktop: false, minMargin: 0 }

const MAX_TOASTS = 4

function notify(a: Alert) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  try {
    new Notification('SkySpread', { body: a.message, tag: a.key })
  } catch {
    // some browsers only allow notifications from a service worker, toasts still work
  }
}

/**
 * Recomputes alerts on every bazaar poll and pops a toast (and optionally a
 * desktop notification) for anything new. An alert that clears and comes
 * back later counts as new again.
 */
export function useAlerts(opts: { products: Product[]; flips: Flip[]; watchlist: string[]; settings: ScoreSettings }) {
  const { products, flips, watchlist, settings } = opts
  const [alertSettings, setAlertSettings] = useLocalStorage<AlertSettings>('skyspread:alerts', DEFAULT_ALERT_SETTINGS)
  const [toasts, setToasts] = useState<Alert[]>([])
  const seen = useRef(new Set<string>())

  const active = useMemo(() => {
    if (!products.length) return []
    const byId = new Map(products.map((p) => [p.id, p]))
    const scored = new Map(
      watchlist.flatMap((id) => {
        const p = byId.get(id)
        return p ? [[id, scoreProduct(p, settings)] as const] : []
      }),
    )
    return [...positionAlerts(flips, byId), ...marginAlerts(watchlist, scored, alertSettings.minMargin)]
  }, [products, flips, watchlist, settings, alertSettings.minMargin])

  useEffect(() => {
    const fresh = freshAlerts(seen.current, active)
    seen.current = new Set(active.map((a) => a.key))
    if (!fresh.length) return
    setToasts((t) => [...fresh, ...t].slice(0, MAX_TOASTS))
    if (alertSettings.desktop) fresh.forEach(notify)
  }, [active, alertSettings.desktop])

  const dismiss = useCallback((key: string) => setToasts((t) => t.filter((a) => a.key !== key)), [])

  const enableDesktop = useCallback(
    async (on: boolean) => {
      if (on && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
        const res = await Notification.requestPermission()
        if (res !== 'granted') return setAlertSettings((s) => ({ ...s, desktop: false }))
      }
      setAlertSettings((s) => ({ ...s, desktop: on }))
    },
    [setAlertSettings],
  )

  return { active, toasts, dismiss, alertSettings, setAlertSettings, enableDesktop }
}
