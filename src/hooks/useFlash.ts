import { useEffect, useRef, useState } from 'react'

/**
 * Returns 'flash-up' / 'flash-down' for a moment after `value` changes, the
 * green/red blink terminals use so you notice a price tick.
 */
export function useFlash(value: number, ms = 900): '' | 'flash-up' | 'flash-down' {
  const prev = useRef(value)
  const [cls, setCls] = useState<'' | 'flash-up' | 'flash-down'>('')

  useEffect(() => {
    if (value === prev.current) return
    setCls(value > prev.current ? 'flash-up' : 'flash-down')
    prev.current = value
    const id = setTimeout(() => setCls(''), ms)
    return () => clearTimeout(id)
  }, [value, ms])

  return cls
}
