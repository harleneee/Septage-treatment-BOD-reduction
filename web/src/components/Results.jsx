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
  return (
    <section aria-live="polite" className="glass flex flex-col gap-3 p-6">
      <span className="kicker">DAO 2016-08, Class C</span>
      <span className={`flex items-center gap-3 font-serif text-[38px] leading-none ${pass ? 'text-pass' : 'text-fail'}`}>
        <span className={`h-3 w-3 rounded-full ${pass ? 'bg-pass' : 'bg-fail'} shadow-[0_0_18px_currentColor]`} aria-hidden="true" />
        {pass ? 'Pass' : 'Fail'}
      </span>
      <p className="text-[12.5px] leading-relaxed text-haze">
        Final BOD {fmt(summary.effluent_bod_mg_l)} mg/L {pass ? '≤' : '>'} {fmt(summary.limit_mg_l, 0)} mg/L limit.
      </p>
      {children}
    </section>
  )
}
