import { useEffect, useRef, useState } from 'react'

/**
 * Tracks an element's width so SVG charts can draw at their real size.
 * With a fixed viewBox the whole chart, text included, scales with the
 * container, which made labels huge in wide panels.
 */
export function useWidth<T extends HTMLElement>(fallback = 560) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(fallback)

  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width)
      if (w > 0) setWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return [ref, width] as const
}
