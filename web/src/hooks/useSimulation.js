import { useEffect, useRef, useState } from 'react'
import { simulate } from '../api.js'
import { toRequest } from '../lib/request.js'

// Calls the API whenever inputs change (debounced), keeping the last
// result on screen while the next one loads.
export function useSimulation(inputs, delay = 140) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    if (!inputs) return
    const id = ++seq.current
    setLoading(true)
    const timer = setTimeout(() => {
      simulate(toRequest(inputs))
        .then((r) => { if (id === seq.current) { setResult(r); setError(null) } })
        .catch((e) => { if (id === seq.current) setError(e.message) })
        .finally(() => { if (id === seq.current) setLoading(false) })
    }, delay)
    return () => clearTimeout(timer)
  }, [inputs, delay])

  return { result, error, loading }
}
