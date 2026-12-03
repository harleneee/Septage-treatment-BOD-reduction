// Simulation tab extras, matching the Streamlit app: "What changes when treatment
// time changes?" (kinetic mode only) and "How was this calculated?".
import Panel from './Panel.jsx'
import { LineChart } from './Charts.jsx'
import { fmt } from '../lib/format.js'

export function TreatmentTime({ data, inputs }) {
  if (!data) return null
  const { tau_hours: tau, baseline_effluent_mg_l: base, selected_effluent_mg_l: sel } = data
  const same = Math.abs(data.selected_tau_hours - tau.baseline) < 1e-9
  const sentence = same
    ? `The time is still at the ${tau.baseline}-hour baseline, so turning this option on gives the same BOD result.`
    : sel > base ? 'Less time in the tank leaves more BOD in the treated water.'
      : 'More time in the tank leaves less BOD in the treated water.'
  const points = data.sweep.filter((r) => r.reactor === data.reactor).map((r) => ({ x: r.tau_hours, y: r.effluent_bod_mg_l }))
  return (
    <Panel title="What changes when treatment time changes?" description={sentence}>
      <div className="grid grid-cols-2 gap-4">
        {[[`At ${tau.baseline} hours`, base], [`At ${fmt(data.selected_tau_hours, 1)} hours`, sel]].map(([label, v]) => (
          <div key={label} className="glass-tile p-4">
            <span className="eyebrow">{label}</span>
            <span className="mt-2 block font-serif text-[30px] leading-none tabular-nums text-mist">{fmt(v)} <span className="text-[13px] text-faint">mg/L</span></span>
          </div>
        ))}
      </div>
      <LineChart height={320} series={[{ name: data.reactor.toUpperCase(), points, markers: false }]}
        dots={[{ x: data.selected_tau_hours, y: sel, label: 'Selected time', color: '#f3d58a' }]}
        xTicks={[tau.min, 12, 18, tau.baseline, tau.max]} xFormat={(v) => `${v} h`}
        xLabel="Time in biological tank (hours)" yLabel="Treated BOD (mg/L)" limit={inputs.limit} />
      <p className="text-[12px] text-faint">
        A model prediction for {data.kinetic_plant}-type biological treatment. Treatment time is varied while other inputs stay fixed.
      </p>
    </Panel>
  )
}

export function HowCalculated({ result, inputs }) {
  const rows = result.stages.filter((r) => r.present || (inputs.custom && r.removal_fraction > 0))
  return (
    <details className="glass-tile group px-6 py-4">
      <summary className="cursor-pointer list-none text-[14px] text-mist marker:hidden">
        <span className="mr-2 inline-block transition-transform group-open:rotate-90" aria-hidden="true">›</span>
        How was this calculated?
      </summary>
      <div className="mt-3 flex flex-col gap-1.5 text-[13px] text-haze">
        <p>For each treatment step: <span className="text-mist">BOD leaving = BOD entering × (1 − fraction removed)</span>.</p>
        {rows.map((r) => (
          <p key={r.stage} className="tabular-nums">
            {r.unit}: {fmt(r.bod_in_mg_l)} × (1 − {r.removal_fraction.toFixed(4)}) = <span className="text-mist">{fmt(r.bod_out_mg_l)} mg/L</span>
          </p>
        ))}
        <OverallAndLoad summary={result.summary} c0={rows.length ? result.stages[0].bod_in_mg_l : inputs.c0} flow={inputs.flow} />
        <Threshold stages={result.stages} limit={result.summary.limit_mg_l} />
        {inputs.kinetic && (
          <p>
            Biological removal uses the {inputs.reactor.toUpperCase()} kinetic option: {inputs.reactor === 'cstr' ? 'η = kτ / (1 + kτ)' : 'η = 1 − exp(−kτ)'}.
            k = {result.params.k_per_day.toFixed(3)} per day; τ = {fmt(result.params.tau_hours, 1)} hours. This is a model scenario.
          </p>
        )}
      </div>
    </details>
  )
}

// The other two result cards: overall removal and BOD load. Same unit switch as
// the BOD load card (g/day when the flow is under 1 m3/day). 1 mg/L = 1 g/m3, so
// BOD (mg/L) x flow (m3/day) is grams per day; divided by 1,000 it is kg per day.
function OverallAndLoad({ summary, c0, flow }) {
  const out = summary.effluent_bod_mg_l
  const kg = flow >= 1
  const unit = kg ? 'kg/day' : 'g/day'
  const conv = kg ? ' ÷ 1,000' : ''
  const lin = summary.influent_load_kg_day * (kg ? 1 : 1000)
  const lout = summary.effluent_load_kg_day * (kg ? 1 : 1000)
  return (
    <>
      <p className="mt-2 tabular-nums">
        Overall removal = (BOD in − BOD out) ÷ BOD in = ({fmt(c0)} − {fmt(out)}) ÷ {fmt(c0)} = <span className="text-mist">{fmt(summary.overall_removal_pct)}%</span>
      </p>
      <p className="tabular-nums">
        BOD load = BOD × flow{conv}. In: {fmt(c0)} × {fmt(flow)}{conv} = <span className="text-mist">{fmt(lin)} {unit}</span>.
        Out: {fmt(out)} × {fmt(flow)}{conv} = <span className="text-mist">{fmt(lout)} {unit}</span>
      </p>
    </>
  )
}

// What-if: the strongest raw septage that still meets the limit, with every stage
// kept as it is in this run (paper Eq. 14). Each stage leaves the same share at any
// strength, so the treated water is raw BOD x (share left after all stages).
function Threshold({ stages, limit }) {
  const c0 = stages[0].bod_in_mg_l
  const left = stages.reduce((a, st) => a * (1 - st.removal_fraction), 1)
  if (!(left > 0)) {
    return (
      <div className="mt-3 border-t border-white/10 pt-3">
        <p className="text-mist">What if the septage were stronger?</p>
        <p>A stage removes all of the BOD, so septage of any strength would pass.</p>
      </div>
    )
  }
  const max = limit / left
  const now = Number.isInteger(c0) ? fmt(c0, 0) : fmt(c0, 1)
  const ratio = max / c0
  return (
    <div className="mt-3 border-t border-white/10 pt-3">
      <p className="text-mist">What if the septage were stronger?</p>
      <p className="tabular-nums">
        Strongest raw septage that still passes = limit ÷ share left after all stages
        = {fmt(limit, 0)} ÷ {left.toFixed(4)} = <span className="text-mist">{fmt(max, 0)} mg/L</span>
      </p>
      <p className="tabular-nums">
        {max >= c0
          ? <>Now {now} mg/L, so septage up to about {ratio.toFixed(1)} times stronger would still pass.</>
          : <>Now {now} mg/L, which is already above this, so it fails.</>}
      </p>
    </div>
  )
}
