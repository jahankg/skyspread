import { useEffect, useState } from 'react'
import { ago } from '../lib/format'
import { SkyClock } from './SkyClock'

interface Props {
  updatedAt: number | null
  /** when the next bazaar request goes out */
  nextAt?: number | null
  error: string | null
  children?: React.ReactNode
  /** rendered at the far right, after the live indicator */
  actions?: React.ReactNode
}

const STALE_MS = 3 * 60_000

export function Header({ updatedAt, nextAt = null, error, children, actions }: Props) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const status = error ? 'error' : updatedAt && now - updatedAt > STALE_MS ? 'stale' : ''

  const statusText = error ? 'Connection issue' : updatedAt ? `Bazaar · ${ago(updatedAt, now)}` : 'Connecting…'

  return (
    <header className="header">
      <div className="brand">
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="6" fill="#2a2e39" />
          <path
            d="M7 21l6-7 5 4 7-9"
            fill="none"
            stroke="#26a69a"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="brand-name">SkySpread</span>
      </div>
      {children}
      <div className="header-spacer" />
      <SkyClock />
      <div className="live" title={error ?? statusText}>
        <span className={`live-dot ${status}`} />
        <span className="live-text">{statusText}</span>
        {nextAt !== null && !error && updatedAt && (
          <span className="next-poll num" title="Hypixel publishes a new bazaar snapshot every 20 seconds">
            · next {Math.max(0, Math.ceil((nextAt - now) / 1000))}s
          </span>
        )}
      </div>
      {actions}
    </header>
  )
}
