import { useEffect, useRef, useState } from 'react'
import { toRequest } from '../lib/request.js'

// Calls an API function with the current inputs (debounced); keeps the last
// result on screen while the next one loads.
export function usePost(fn, inputs, delay = 160) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const seq = useRef(0)
  useEffect(() => {
    if (!inputs) return
    const id = ++seq.current
    const t = setTimeout(() => {
      fn(toRequest(inputs))
        .then((d) => { if (id === seq.current) { setData(d); setError(null) } })
        .catch((e) => { if (id === seq.current) setError(e.message) })
    }, delay)
    return () => clearTimeout(t)
  }, [fn, inputs, delay])
  return { data, error }
}
