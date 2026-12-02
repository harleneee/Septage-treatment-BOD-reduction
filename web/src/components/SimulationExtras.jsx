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
