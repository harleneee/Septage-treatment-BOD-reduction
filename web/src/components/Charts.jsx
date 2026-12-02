// Lightweight charts styled for the glass UI. Values are always labelled
// directly, so nothing depends on colour alone.
import { fmt } from '../lib/format.js'

// Vertical bars on a linear scale, with an optional limit line. Value labels sit
// above the bar, or above the limit line when the bar is shorter, so they never cross it.
export function VBarChart({ items, limit, unit = 'mg/L', height = 280 }) {
  const max = Math.max(...items.map((d) => d.value), limit ?? 0) * 1.12 || 1
  const limitPct = limit !== undefined ? (limit / max) * 100 : 0
  const cols = { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }
  return (
    <div>
      {limit !== undefined && (
        <p className="mb-3 flex items-center gap-2 text-[12px] text-haze">
          <span aria-hidden="true" className="inline-block w-6 border-t border-dashed border-fail" /> Limit {fmt(limit, 0)} {unit}
        </p>
      )}
      <div className="relative mt-5" style={{ height }}>
        {limit !== undefined && (
          <div aria-hidden="true" className="absolute inset-x-0 border-t border-dashed border-fail/80" style={{ bottom: `${limitPct}%` }} />
        )}
        <div className="absolute inset-0 grid gap-3" style={cols}>
          {items.map((d) => {
            const h = Math.max(0.6, (d.value / max) * 100)
            const labelAt = Math.max(h, limit !== undefined && h < limitPct + 4 ? limitPct : 0)
            return (
              <div key={d.label} className={`relative h-full ${d.dim ? 'opacity-45' : ''}`}>
                <div className="absolute inset-x-0 bottom-0 rounded-t-[14px] bg-gradient-to-t from-[#8c6a3f]/85 to-[#c8a46e]/55" style={{ height: `${h}%` }} />
                <span className="absolute inset-x-0 text-center font-serif text-[16px] tabular-nums text-mist" style={{ bottom: `calc(${labelAt}% + 6px)` }}>
                  {fmt(d.value)}
                </span>
              </div>
            )
          })}
        </div>
      </div>
      <div className="mt-2 grid gap-3 border-t border-white/15 pt-2" style={cols}>
        {items.map((d) => (
          <div key={d.label} className={`min-w-0 text-center ${d.dim ? 'opacity-55' : ''}`}>
            <span className="block text-[12px] leading-tight text-mist">{d.label}</span>
            {d.note && <span className="mt-0.5 block truncate text-[11px] text-faint" title={d.note}>{d.note}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

// Horizontal bars, largest first by the caller's order.
export function HBarChart({ items, max: maxIn }) {
  const max = maxIn ?? (Math.max(...items.map((d) => Math.abs(d.value))) || 1)
  return (
    <ul className="flex flex-col gap-3">
      {items.map((d) => (
        <li key={d.label} className={d.dim ? 'opacity-50' : ''}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-[13px] text-mist">{d.label}</span>
            <span className="shrink-0 font-serif text-[17px] tabular-nums text-mist">{d.display ?? fmt(d.value)}</span>
          </div>
          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gradient-to-r from-[#d8eef3]/70 to-white/90"
              style={{ width: `${(Math.abs(d.value) / max) * 100}%` }} />
          </div>
          {d.note && <span className="mt-1 block text-[11.5px] text-faint">{d.note}</span>}
        </li>
      ))}
    </ul>
  )
}

// Line chart: effluent BOD against the change in one stage's removal rate.
// Each series gets its own marker shape and dash pattern plus a direct label.
const MARKS = [
  { dash: '', shape: 'circle' },
  { dash: '6 5', shape: 'square' },
  { dash: '2 4', shape: 'diamond' },
  { dash: '10 4 2 4', shape: 'triangle' },
]

function Marker({ x, y, shape }) {
  const s = 4.5
  if (shape === 'square') return <rect x={x - s} y={y - s} width={2 * s} height={2 * s} fill="#fff" />
  if (shape === 'diamond') return <path d={`M${x} ${y - s - 1}L${x + s + 1} ${y}L${x} ${y + s + 1}L${x - s - 1} ${y}Z`} fill="#fff" />
  if (shape === 'triangle') return <path d={`M${x} ${y - s - 1}L${x + s + 1} ${y + s}L${x - s - 1} ${y + s}Z`} fill="#fff" />
  return <circle cx={x} cy={y} r={s} fill="#fff" />
}

// General line chart.
//   series:  [{ name, points: [{x, y}], markers = true }]  (lines; own dash + marker each)
//   dots:    [{ x, y, label }]  extra measured points drawn as rings
//   vline:   { x, label }        vertical marker (e.g. a threshold)
//   band:    { from, to, label } shaded x-range
//   xTicks / xFormat:            tick positions and their labels
export function LineChart({ series, xTicks, xFormat = (v) => v, xLabel, yLabel, limit, dots = [], vline, band, height = 360 }) {
  const W = 900, H = height, L = 76, R = 190, T = 22, B = 58
  const xs = series.flatMap((s) => s.points.map((p) => p.x)).concat(dots.map((d) => d.x))
  const ys = series.flatMap((s) => s.points.map((p) => p.y)).concat(dots.map((d) => d.y))
  const dataMax = Math.max(...ys)
  const showLimit = limit !== undefined && limit <= dataMax * 1.25
  const yMax = (showLimit ? Math.max(dataMax, limit) : dataMax) * 1.15
  const xMin = Math.min(...xs, ...(xTicks ?? [])), xMax = Math.max(...xs, ...(xTicks ?? []))
  const X = (v) => L + ((v - xMin) / (xMax - xMin)) * (W - L - R)
  const Y = (v) => T + (1 - v / yMax) * (H - T - B)
  const yTicks = Array.from({ length: 5 }, (_, i) => (yMax / 4) * i)
  const ticks = xTicks ?? [...new Set(xs)].sort((a, b) => a - b)
  const ends = series.map((s, i) => ({ i, y: Y(s.points[s.points.length - 1].y) })).sort((a, b) => a.y - b.y)
  for (let k = 1; k < ends.length; k++) ends[k].y = Math.max(ends[k].y, ends[k - 1].y + 20)
  const labelY = Object.fromEntries(ends.map((e) => [e.i, e.y]))
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${yLabel} against ${xLabel}`}>
        {band && (
          <g>
            <rect x={X(Math.max(band.from, xMin))} y={T} width={X(Math.min(band.to, xMax)) - X(Math.max(band.from, xMin))} height={H - T - B} fill="rgba(255,159,149,.10)" />
            <text x={X(Math.max(band.from, xMin)) + 8} y={T + 18} fontSize="14" fill="#ff9f95">{band.label}</text>
          </g>
        )}
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} stroke="rgba(220,245,252,.13)" />
            <text x={L - 12} y={Y(t) + 5} textAnchor="end" fontSize="15" fill="#8fb0ba">{fmt(t, 1)}</text>
          </g>
        ))}
        {ticks.map((v) => (
          <text key={v} x={X(v)} y={H - B + 26} textAnchor="middle" fontSize="15" fill="#8fb0ba">{xFormat(v)}</text>
        ))}
        <text x={(L + W - R) / 2} y={H - 8} textAnchor="middle" fontSize="15" fill="#b9d3db">{xLabel}</text>
        <text x={18} y={T + (H - T - B) / 2} textAnchor="middle" fontSize="15" fill="#b9d3db"
          transform={`rotate(-90 18 ${T + (H - T - B) / 2})`}>{yLabel}</text>
        {showLimit && (
          <g>
            <line x1={L} x2={W - R} y1={Y(limit)} y2={Y(limit)} stroke="#ff9f95" strokeDasharray="6 6" />
            <text x={W - R + 12} y={Y(limit) + 5} fontSize="15" fill="#ff9f95">Limit {fmt(limit, 0)}</text>
          </g>
        )}
        {vline && vline.x >= xMin && vline.x <= xMax && (
          <g>
            <line x1={X(vline.x)} x2={X(vline.x)} y1={T} y2={H - B} stroke="#f3d58a" strokeDasharray="3 5" />
            <text x={X(vline.x) + 8} y={T + 38} fontSize="14" fill="#f3d58a">{vline.label}</text>
          </g>
        )}
        {series.map((s, i) => {
          const m = MARKS[i % MARKS.length]
          const d = s.points.map((p, j) => `${j ? 'L' : 'M'}${X(p.x)} ${Y(p.y)}`).join(' ')
          const last = s.points[s.points.length - 1]
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke="#eaf6f9" strokeWidth="2.5" strokeDasharray={m.dash} opacity="0.92" />
              {s.markers !== false && s.points.map((p) => <Marker key={p.x} x={X(p.x)} y={Y(p.y)} shape={m.shape} />)}
              <text x={X(last.x) + 14} y={labelY[i] + 5} fontSize="16" fill="#eaf6f9">{s.name}</text>
            </g>
          )
        })}
        {dots.map((d) => (
          <g key={`${d.x}-${d.label}`}>
            <circle cx={X(d.x)} cy={Y(d.y)} r="6" fill="none" stroke={d.color ?? '#8fe3b0'} strokeWidth="2" />
            <title>{d.label}</title>
          </g>
        ))}
      </svg>
      {!showLimit && limit !== undefined && (
        <figcaption className="mt-2 text-[12px] text-faint">Every value here is below the {fmt(limit, 0)} mg/L limit, so the limit line is off the top of the chart.</figcaption>
      )}
    </figure>
  )
}
