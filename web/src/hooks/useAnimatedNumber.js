import { useEffect, useRef, useState } from 'react'

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Eases a displayed number toward its new value (display only).
export function useAnimatedNumber(value, duration = 450) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    if (value === null || value === undefined) return
    if (reduced() || from.current === null || from.current === undefined) {
      from.current = value
      setShown(value)
      return
    }
    const start = performance.now(), a = from.current, b = value
    let frame
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration)
      const e = 1 - Math.pow(1 - t, 3)
      setShown(a + (b - a) * e)
      if (t < 1) frame = requestAnimationFrame(tick)
      else from.current = b
    }
    frame = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(frame); from.current = b }
  }, [value, duration])
  return shown
}
