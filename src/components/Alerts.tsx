import { useEffect, useRef, useState } from 'react'
import type { Alert } from '../lib/alerts'
import type { AlertSettings } from '../hooks/useAlerts'

const ICON: Record<Alert['kind'], string> = { outbid: '▲', undercut: '▼', margin: '◆' }

interface MenuProps {
  active: Alert[]
  settings: AlertSettings
  onSettings: (s: AlertSettings) => void
  onDesktop: (on: boolean) => void
  onOpenItem: (id: string) => void
}

export function AlertsMenu({ active, settings, onSettings, onDesktop, onOpenItem }: MenuProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  // close when clicking anywhere else
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div className="alerts" ref={ref}>
      <button className={`btn bell ${open ? 'active' : ''}`} onClick={() => setOpen((o) => !o)} aria-label="Alerts">
        🔔{active.length > 0 && <span className="badge">{active.length}</span>}
      </button>
      {open && (
        <div className="alerts-menu" role="dialog" aria-label="Alerts panel">
          <div className="panel-title">Active alerts</div>
          {active.length ? (
            <ul className="alert-list">
              {active.map((a) => (
                <li key={a.key}>
                  <button
                    className={`alert-item ${a.kind}`}
                    onClick={() => {
                      onOpenItem(a.itemId)
                      setOpen(false)
                    }}
                  >
                    <span className="alert-icon">{ICON[a.kind]}</span>
                    {a.message}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">All quiet. Open flips in the journal get checked for undercuts every poll.</div>
          )}
          <div className="alerts-settings">
            <label className="check">
              <input type="checkbox" checked={settings.desktop} onChange={(e) => onDesktop(e.target.checked)} />
              Desktop notifications
            </label>
            <label className="inline-field">
              Watchlist margin ≥
              <input
                className="input num"
                type="number"
                min={0}
                step={1}
                style={{ width: 60 }}
                value={Math.round(settings.minMargin * 100) || ''}
                placeholder="off"
                onChange={(e) => onSettings({ ...settings, minMargin: Math.max(0, Number(e.target.value) || 0) / 100 })}
                aria-label="Watchlist margin threshold"
              />
              %
            </label>
          </div>
        </div>
      )}
    </div>
  )
}

const TOAST_MS = 8000

export function Toasts({
  toasts,
  onDismiss,
  onOpenItem,
}: {
  toasts: Alert[]
  onDismiss: (key: string) => void
  onOpenItem: (id: string) => void
}) {
  useEffect(() => {
    if (!toasts.length) return
    const timers = toasts.map((t) => setTimeout(() => onDismiss(t.key), TOAST_MS))
    return () => timers.forEach(clearTimeout)
  }, [toasts, onDismiss])

  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.key} className={`toast ${t.kind}`} role="status">
          <button className="link" onClick={() => onOpenItem(t.itemId)}>
            <span className="alert-icon">{ICON[t.kind]}</span> {t.message}
          </button>
          <button className="btn" aria-label="Dismiss" onClick={() => onDismiss(t.key)}>
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}
