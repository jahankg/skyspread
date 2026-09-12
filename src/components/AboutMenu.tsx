import { useEffect, useRef, useState } from 'react'

/**
 * Small info popover in the header. Mostly here for credits: the chart
 * library's license asks for a visible link to tradingview.com somewhere on
 * the site, and this keeps it off the charts themselves.
 */
export function AboutMenu() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  return (
    <div className="alerts" ref={ref}>
      <button className={`btn ${open ? 'active' : ''}`} onClick={() => setOpen((o) => !o)} aria-label="About">
        ⓘ
      </button>
      {open && (
        <div className="alerts-menu about-menu" role="dialog" aria-label="About SkySpread">
          <div className="panel-title">About</div>
          <p>
            Live order books from the <a href="https://api.hypixel.net/">Hypixel API</a>, price history from SkySpread's
            own archive with <a href="https://sky.coflnet.com/">Coflnet</a> as a fallback.
          </p>
          <p>
            Charts by{' '}
            <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
              TradingView Lightweight Charts™
            </a>
            .
          </p>
          <p className="muted">Not affiliated with Hypixel. Orders are always placed by hand in-game.</p>
        </div>
      )}
    </div>
  )
}
