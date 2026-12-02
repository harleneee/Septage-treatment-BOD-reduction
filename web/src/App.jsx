import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAnimationHtml, getConfig, getKinetics, getRequiredTreatment } from './api.js'
import { toRequest } from './lib/request.js'
import { useSimulation } from './hooks/useSimulation.js'
import Background from './components/Background.jsx'
import TopBar from './components/TopBar.jsx'
import Tabs from './components/Tabs.jsx'
import InputsPanel from './components/InputsPanel.jsx'
import { ResultCards, StatusCard } from './components/Results.jsx'
import AnimationPanel from './components/AnimationPanel.jsx'
import StageGraph from './components/StageGraph.jsx'
import { BodProfile } from './components/StagesView.jsx'
import PresetNote from './components/PresetNote.jsx'
import { usePost } from './hooks/usePost.js'
import { HowCalculated, TreatmentTime } from './components/SimulationExtras.jsx'
import RequiredTreatment from './components/RequiredTreatment.jsx'
import ShareNeeded from './components/ShareNeeded.jsx'


// Inputs for a preset, exactly as the data files define it.
function presetInputs(config, preset) {
  return {
    plant: preset.plant,          // the preset the values come from (also for Custom)
    custom: false,
    c0: preset.c0_mg_l,
    flow: preset.flow_m3_day,
    limit: config.limit_mg_l,
    removal: [...preset.removal],
    kinetic: false,
    reactor: config.reactor_default,
    tau: config.tau_hours.baseline,
  }
}

// The values that make a run "Custom" when edited (same as the Streamlit app:
// C0, Q, limit and the 4 removal rates).
const valuesOf = (s) => [s.c0, s.flow, s.limit, ...s.removal]
const sameValues = (a, b) => valuesOf(a).every((v, i) => Math.abs(v - valuesOf(b)[i]) <= 1e-9 * Math.max(1, Math.abs(v)))

export default function App() {
  const [config, setConfig] = useState(null)
  const [configError, setConfigError] = useState(null)
  const [tab, setTab] = useState('simulation')
  const [inputs, setRawInputs] = useState(null)
  const [anim, setAnim] = useState({ run: null, running: false, error: null })
  const runCount = useRef(0)

  useEffect(() => {
    getConfig()
      .then((cfg) => {
        setConfig(cfg)
        const base = cfg.presets.find((p) => p.plant === cfg.baseline_plant) ?? cfg.presets[0]
        setRawInputs(presetInputs(cfg, base))
      })
      .catch((e) => setConfigError(e.message))
  }, [])

  const presetOf = useCallback((name) => config?.presets.find((p) => p.plant === name), [config])
  const preset = useMemo(() => presetOf(inputs?.plant), [presetOf, inputs?.plant])

  // Editing a value away from the preset switches the selection to Custom.
  const setInputs = useCallback((updater) => {
    setRawInputs((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      const base = presetInputs(config, presetOf(next.plant))
      return { ...next, custom: next.custom || !sameValues(next, base) }
    })
  }, [config, presetOf])

  const { result, error } = useSimulation(inputs)
  const kin = usePost(getKinetics, inputs?.kinetic ? inputs : null)
  // Stage-3 time needed to pass (Baliwag only: k is calibrated on its tank).
  const kineticPlant = config?.kinetic_plant ?? 'Baliwag'
  const req = usePost(getRequiredTreatment, inputs?.plant === kineticPlant ? inputs : null)
  const edited = config && preset && inputs
    ? inputs.custom || JSON.stringify(inputs) !== JSON.stringify(presetInputs(config, preset))
    : false

  const runSimulation = useCallback(async () => {
    if (!inputs) return
    const snapshot = JSON.stringify(inputs)
    const id = ++runCount.current
    setAnim((a) => ({ ...a, running: true, error: null }))
    try {
      const html = await getAnimationHtml({ ...toRequest(inputs), run_id: id })
      setAnim({ run: { id, html, inputs: snapshot }, running: false, error: null })
    } catch (e) {
      setAnim((a) => ({ ...a, running: false, error: e.message }))
    }
  }, [inputs])

  if (configError) {
    return (
      <Shell>
        <section className="glass m-auto max-w-md p-8">
          <h1 className="font-serif text-[24px] text-mist">The simulator can't reach its backend</h1>
          <p className="mt-2 text-[14px] text-haze">Start it with <code>uvicorn api.main:app --port 8000</code> from the repo folder, then reload this page.</p>
          <p className="mt-2 text-[12px] text-faint">{configError}</p>
        </section>
      </Shell>
    )
  }
  if (!config || !inputs || !preset) {
    return <Shell><p className="m-auto text-haze">Loading…</p></Shell>
  }

  const choosePlant = (name) => setRawInputs(presetInputs(config, presetOf(name)))
  const chooseCustom = () => setRawInputs((s) => ({ ...s, custom: true }))
  const stale = anim.run && anim.run.inputs !== JSON.stringify(inputs)
  const plantLabel = inputs.custom ? 'Custom' : preset.plant

  return (
    <Shell>
      <TopBar presets={config.presets} plant={inputs.plant} custom={inputs.custom}
        onPlant={choosePlant} onCustom={chooseCustom}
        verified={result ? result.verification.match : true} />

      <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Tabs tab={tab} onTab={setTab} />
          <PresetNote preset={preset} custom={inputs.custom} baseline={config.baseline_plant} />

          {tab === 'simulation' && (
            <div id="panel-simulation" role="tabpanel" aria-labelledby="tab-simulation" className="flex min-w-0 flex-col gap-5">
              {result ? (
                <>
                  {anim.run
                    ? <AnimationPanel run={anim.run} stale={stale} onRun={runSimulation} running={anim.running} error={anim.error} />
                    : <StageGraph result={result} inputs={inputs} plantLabel={plantLabel} error={anim.error} />}
                  {anim.run && <StageGraph compact result={result} inputs={inputs} plantLabel={plantLabel} />}
                  <ResultCards summary={result.summary} c0={inputs.c0} flow={inputs.flow} />
                  {inputs.kinetic && <TreatmentTime data={kin.data} inputs={inputs} />}
                  <HowCalculated result={result} inputs={inputs} />
                </>
              ) : (
                <section className="glass-tile grid place-items-center p-8 text-haze">Running model…</section>
              )}
            </div>
          )}

          {tab === 'results' && result && (
            <div id="panel-results" role="tabpanel" aria-labelledby="tab-results" className="flex min-w-0 flex-col gap-5">
              <BodProfile result={result} inputs={inputs} plantLabel={plantLabel} />
              <p className={`glass-tile px-5 py-3 text-[13px] ${result.verification.match ? 'text-pass' : 'text-fail'}`}>
                Calculation check: {result.verification.match
                  ? 'stage calculations match the independent closed-form result.'
                  : 'calculation mismatch.'}
              </p>
            </div>
          )}
          {error && <p role="alert" className="glass-tile px-5 py-3 text-[13px] text-fail">{error}</p>}
        </div>

        <aside className="flex min-w-0 flex-col gap-5">
          <InputsPanel config={config} preset={preset} inputs={inputs} setInputs={setInputs}
            result={result} edited={edited} onReset={() => setRawInputs(presetInputs(config, preset))}
            onRun={() => { setTab('simulation'); runSimulation() }} running={anim.running} />
          {result && (
            <StatusCard summary={result.summary}>
              {!result.summary.meets_limit && inputs.plant === kineticPlant && req.data && (
                <RequiredTreatment data={req.data} stages={result.stages} inputs={inputs} />
              )}
              {!result.summary.meets_limit && inputs.plant !== kineticPlant && (
                <ShareNeeded stages={result.stages} limit={inputs.limit} />
              )}
            </StatusCard>
          )}
        </aside>
      </div>
    </Shell>
  )
}

function Shell({ children }) {
  return (
    <>
      <Background />
      <div className="mx-auto flex min-h-full max-w-[1500px] flex-col gap-5 px-4 py-5 lg:px-8 lg:py-6">{children}</div>
    </>
  )
}
