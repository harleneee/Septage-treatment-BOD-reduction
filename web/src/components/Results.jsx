import { useAnimatedNumber } from '../hooks/useAnimatedNumber.js'
import { fmt } from '../lib/format.js'

function Metric({ label, value, unit, sub }) {
  return (
    <div className="glass-tile flex min-w-0 flex-col justify-between gap-3 p-5">
      <span className="eyebrow">{label}</span>
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0">{value}<span className="text-[13px] text-faint">{unit}</span></span>
      {sub && <span className="text-[11.5px] leading-snug text-faint">{sub}</span>}
    </div>
  )
}

const Big = ({ v }) => <span className="font-serif text-[40px] leading-none tabular-nums text-mist">{fmt(v)}</span>

export function ResultCards({ summary, c0, flow }) {
  const scale = flow < 1 ? 1000 : 1
  const eff = useAnimatedNumber(summary.effluent_bod_mg_l)
  const rem = useAnimatedNumber(summary.overall_removal_pct)
  const lin = useAnimatedNumber(summary.influent_load_kg_day * scale)
  const lout = useAnimatedNumber(summary.effluent_load_kg_day * scale)
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <Metric label="Final BOD" value={<Big v={eff} />} unit="mg/L" sub={`from ${fmt(c0)} mg/L raw septage`} />
      <Metric label="Overall removal" value={<Big v={rem} />} unit="%" sub="share of BOD removed by all stages" />
      <Metric label="BOD load" unit={scale === 1 ? 'kg/day' : 'g/day'} sub="total BOD per day, in → out"
        value={<span className="font-serif text-[28px] leading-none tabular-nums text-mist">{fmt(lin)} <span className="text-faint">→</span> {fmt(lout)}</span>} />
    </div>
  )
}

// Pass or fail against the effluent limit, for every preset and Custom.
export function StatusCard({ summary, children }) {
  const pass = summary.meets_limit
  const effluent = summary.effluent_bod_mg_l
  const limit = summary.limit_mg_l
  const difference = Math.abs(limit - effluent)
  const barWidth = limit > 0 ? Math.min(100, Math.max(0, effluent / limit * 100)) : 0
  return (
    <section aria-live="polite" className="glass flex flex-col gap-5 p-6" aria-label="BOD reference check">
      <div className="flex items-center justify-between gap-3">
        <span className="kicker">BOD reference check</span>
        <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[12px] font-semibold ${pass ? 'border-pass/40 bg-pass/10 text-pass' : 'border-fail/40 bg-fail/10 text-fail'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${pass ? 'bg-pass' : 'bg-fail'}`} aria-hidden="true" />
          {pass ? 'Pass' : 'Fail'}
        </span>
      </div>
      <div>
        <p className="text-[12px] text-haze">Final BOD</p>
        <p className="mt-1 flex items-baseline gap-2 font-serif tabular-nums text-mist">
          <strong className="text-[42px] font-normal leading-none">{fmt(effluent)}</strong>
          <span className="text-[16px]">mg/L</span>
        </p>
      </div>
      <div>
        <div className="mb-2 flex justify-between gap-2 text-[12px] text-haze">
          <span>0</span><span>Reference limit: {fmt(limit, 0)} mg/L</span>
        </div>
        <div className="relative h-2.5 overflow-hidden rounded-full bg-white/15" role="img" aria-label={`Final BOD ${fmt(effluent)} milligrams per liter; reference limit ${fmt(limit, 0)} milligrams per liter`}>
          <div className={`h-full rounded-full ${pass ? 'bg-pass' : 'bg-fail'}`} style={{ width: `${barWidth}%` }} />
        </div>
        <p className={`mt-2.5 text-[13px] font-medium ${pass ? 'text-pass' : 'text-fail'}`}>
          {fmt(difference)} mg/L {pass ? 'below' : 'above'} the reference limit
        </p>
      </div>
      <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-faint">DAO 2016-08 · Class C comparison</p>
      {children}
    </section>
  )
}
