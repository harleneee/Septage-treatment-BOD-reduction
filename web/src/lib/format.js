// Display formatting only; the API returns unrounded values.
export function fmt(n, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  const a = Math.abs(n)
  if (a !== 0 && a < 1) return Number(n.toPrecision(3)).toString()
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export const pct = (fraction, digits = 2) => fmt(fraction * 100, digits)
