// Thin client for the FastAPI backend (api/main.py).
async function request(path, options) {
  const res = await fetch(path, options)
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`)
  return res.json()
}

const post = (path, body) =>
  request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export const getConfig = () => request('/api/config')
export const simulate = (body) => post('/api/simulate', body)
export const getSensitivity = (body) => post('/api/sensitivity', body)
export const getBenchmark = (body) => post('/api/benchmark', body)
export const getKinetics = (body) => post('/api/kinetics', body)
export const getRequiredTreatment = (body) => post('/api/required-treatment', body)
export const getInfluent =(body) => post('/api/influent', body)
export const getVerification = () => request('/api/verification')

// Server-rendered figures from septage/plots.py (PNG -> object URL).
export async function getConceptualModelUrl(body) {
  const res = await fetch('/api/figure/conceptual-model', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`)
  return URL.createObjectURL(await res.blob())
}

// The existing treatment animation, filled with this run's results (HTML page).
export async function getAnimationHtml(body) {
  const res = await fetch('/api/animation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`)
  return res.text()
}
