import { useEffect, useState } from 'react'
import { formatClock, formatDate, toSkyBlock } from '../lib/calendar/time'

/** The in-game date and time, ticking. An in-game hour is 50 real seconds. */
export function SkyClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(id)
  }, [])
  const d = toSkyBlock(now)
  return (
    <span className="skyclock num" title="SkyBlock time">
      {formatDate(d)} · {formatClock(d)}
    </span>
  )
}
