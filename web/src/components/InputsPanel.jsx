import { NumberField, Segmented, Slider, Toggle } from './Controls.jsx'
import { Play, Reset } from './Icons.jsx'
import { fmt, pct } from '../lib/format.js'

export default function InputsPanel({ config, preset, inputs, setInputs, result, edited, onReset, onRun, running }) {
  const set = (patch) => setInputs((s) => ({ ...s, ...patch }))
  const setRemoval = (i, v) => setInputs((s) => {
    const removal = [...s.removal]; removal[i] = v; return { ...s, removal }
  })
  const bio = config.kinetic_stage_index
  const effective = result?.effective_removal

  const stageSub = (i, isBioKinetic) => {
    if (isBioKinetic) return 'Set by the retention time below'
    if (inputs.custom) return null  // manual values: no plant-specific labels
    return preset.present[i] ? preset.unit_names[i] : 'Not present in this plant'
  }

  // Where each value comes from (same data files as the Streamlit app).
  const mine = 'Your value (Custom). Not from a published dataset.'
  const c0Tip = inputs.custom ? mine : `Raw septage BOD measured for ${preset.plant}: ${fmt(preset.c0_mg_l)} mg/L. Source: ${preset.source}.`
  const flowTip = inputs.custom ? mine : `${preset.flow_basis}. Source: ${preset.flow_source}.`
  const limitTip = `Effluent BOD limit: ${config.limit_source}.`
  const stageTip = (i) => {
    if (inputs.kinetic && i === bio) return `η = ${inputs.reactor === 'cstr' ? 'kτ/(1 + kτ)' : '1 − e^(−kτ)'}, with k calibrated so that τ = 24 h reproduces Baliwag's measured biological removal.`
    if (inputs.custom) return mine
    if (!preset.present[i]) return `${preset.plant} has no unit for this stage, so η = 0 and the BOD passes through unchanged.`
    let cin = preset.c0_mg_l
    for (let j = 0; j < i; j++) cin *= 1 - preset.removal[j]
    const cout = cin * (1 - preset.removal[i])
    return `Calibrated from ${preset.source}: ${preset.unit_names[i]} takes BOD from ${fmt(cin)} to ${fmt(cout)} mg/L, so η = 1 − ${fmt(cout)}/${fmt(cin)}.`
  }
  const tauTip = `Typical retention time range: ${config.tau_source}. The 24-hour baseline is assumed for Baliwag.`

  return (
    <section aria-labelledby="inputs-title" className="glass flex flex-col gap-5 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 id="inputs-title" className="kicker">Inputs</h2>
          {inputs.custom && <p className="mt-1 text-[12px] text-haze">Manual values, started from {preset.plant}</p>}
        </div>
        <button type="button" onClick={onReset} disabled={!edited}
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] text-haze transition-colors hover:bg-white/10 hover:text-mist disabled:pointer-events-none disabled:opacity-0">
          <Reset width={14} height={14} /> Reset to {preset.plant}
        </button>
      </div>

      <button type="button" onClick={onRun} disabled={running}
        className="flex items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-[14.5px] font-medium text-ink shadow-[0_10px_30px_rgba(0,20,30,.25)] transition-transform hover:-translate-y-0.5 disabled:opacity-70">
        <Play width={16} height={16} /> {running ? 'Preparing animation…' : 'Run simulation'}
      </button>

      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <NumberField label="Raw septage BOD (C₀)" unit="mg/L" value={inputs.c0} step={10} tip={c0Tip}
            onChange={(c0) => set({ c0 })} />
        </div>
        <NumberField label="Flow (Q)" unit="m³/day" value={inputs.flow} step={1} tip={flowTip}
          onChange={(flow) => flow > 0 && set({ flow })} />
        <NumberField label="Limit" unit="mg/L" value={inputs.limit} step={5} tip={limitTip} tipPlace="right"
          onChange={(limit) => limit > 0 && set({ limit })} />
      </div>

      <div className="flex flex-col gap-3.5">
        <h3 className="eyebrow">Removal per stage</h3>
        {config.stages.map((name, i) => {
          const isBioKinetic = inputs.kinetic && i === bio
          const value = isBioKinetic && effective ? effective[i] : inputs.removal[i]
          return (
            <Slider key={name} label={`${i + 1}. ${name}`} sub={stageSub(i, isBioKinetic)}
              value={value * 100} min={0} max={99.9} step={0.01} display={`${pct(value)}%`}
              typeable disabled={isBioKinetic} tip={stageTip(i)} onChange={(v) => setRemoval(i, v / 100)} />
          )
        })}
      </div>

      <div className="flex flex-col gap-3.5 border-t border-white/12 pt-4">
        <Toggle label="First-order kinetics (biological stage)" checked={inputs.kinetic}
          onChange={(kinetic) => set({ kinetic })} />
        {inputs.kinetic && (
          <>
            <Segmented label="Reactor type" value={inputs.reactor} onChange={(reactor) => set({ reactor })}
              options={[{ value: 'cstr', label: 'CSTR' }, { value: 'pfr', label: 'PFR' }]} />
            <Slider label="Retention time (τ)" sub={`k = ${result ? result.params.k_per_day.toFixed(2) : '—'} /day, calibrated from Baliwag`}
              value={inputs.tau} min={config.tau_hours.min} max={config.tau_hours.max} step={0.5}
              display={`${inputs.tau} h`} tip={tauTip} onChange={(tau) => set({ tau })} />
          </>
        )}
      </div>
    </section>
  )
}
