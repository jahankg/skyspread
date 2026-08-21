import { useEffect, useState } from 'react'

/**
 * useState that survives reloads. Storage can be blocked (private mode, some
 * embeds) so every access is wrapped and we just fall back to memory.
 */
export function useLocalStorage<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw === null ? initial : (JSON.parse(raw) as T)
    } catch {
      return initial
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // nothing to do
    }
  }, [key, value])

  return [value, setValue] as const
}
