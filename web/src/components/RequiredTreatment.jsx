// Under "Fail": the stage-3 retention time needed to pass (Baliwag only), and a
// "How is this computed?" popup that works it out step by step. Every number
// comes from /api/required-treatment (septage/model.py: required_treatment).
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fmt } from '../lib/format.js'

const BIO = 2
const TANK = { pfr: 'plug-flow tank', cstr: 'fully mixed tank' }
const f1 = (x) => fmt(x, 1)
const sh = (x) => x.toFixed(4)
const pc = (x) => `${(x * 100).toFixed(1)} %`
const isAtStd = (cur, std) => Math.abs(cur - std) < 0.05

// Math typography: italic serif variables with real sub/superscripts.
const V = ({ v, s }) => <span className="font-serif italic">{v}{s !== undefined && <sub className="not-italic">{s}</sub>}</span>
const Eq = ({ children }) => <p className="font-serif text-[15px] leading-relaxed text-mist tabular-nums">{children}</p>
const Sub = ({ children }) => <p className="text-[13px] leading-relaxed text-haze tabular-nums">{children}</p>

export default function RequiredTreatment({ data, stages, inputs }) {
  const [open, setOpen] = useState(false)
  const reactor = inputs.reactor === 'pfr' ? 'pfr' : 'cstr'
  const r = data.by_reactor[reactor]
  const [lo, hi] = data.tau_range_hours
  const std = data.tau_std_hours
  const cur = r.tau_current_hours
  const atStd = isAtStd(cur, std)
  const strong = (x) => <strong className="font-semibold text-mist">{f1(x)} h</strong>
  const range = r.range === 'above range' && <>, above the typical {lo}–{hi} h range</>

  // Kinetics off: the tank stays at the 24 h standard and the stage-3 share is how
  // well it works in that time (k is set from it). Kinetics on: the time on the slider.
  const own = data.k_from === 'share' && Math.abs(data.eta3_current - BALIWAG_ETA3) > 1e-6
  const noRate = data.k_from === 'none'
  const pct = (x) => <strong className="font-semibold text-mist">{(x * 100).toFixed(1)}%</strong>

  let line
  if (!data.needs_biological) {
    line = <>The other stages alone bring this septage under the limit.</>
  } else if (noRate) {
    line = <>Stage 3 removes nothing, so more time in the tank cannot help. To pass, it must remove at least {pct(data.eta3_required)}.</>
  } else {
    line = <>{own && <>With stage 3 removing {pct(data.eta3_current)} in {std} h, </>}{own ? 'it' : 'To pass, stage 3'} needs {strong(r.tau_required_hours)} in the tank{own ? ' to pass' : ''} instead of {strong(cur)} <span className="tabular-nums">(+{f1(r.extra_hours)} h)</span>{range}.</>
  }
  const note = own
    ? <>Model estimate for a {TANK[reactor]}, with k set so that {std} h gives your {(data.eta3_current * 100).toFixed(1)}%.</>
    : <>Model estimate for a {TANK[reactor]}, using k calibrated on Baliwag.</>

  return (
    <div className="mt-1 flex flex-col gap-2 border-t border-white/10 pt-3">
      <p className="text-[12.5px] leading-relaxed text-haze">{line}</p>
      {!noRate && data.needs_biological && <p className="text-[11.5px] text-faint">{note}</p>}
      {!noRate && <button type="button" onClick={() => setOpen(true)}
        className="self-start text-[12.5px] text-mist underline decoration-white/30 underline-offset-4 transition-colors hover:decoration-white/80">
        How is this computed?
      </button>}
      {open && <Explainer data={data} stages={stages} reactor={reactor} kinetic={inputs.kinetic} own={own} flow={inputs.flow} onClose={() => setOpen(false)} />}
    </div>
  )
}

function Explainer({ data, stages, reactor, kinetic, own, flow, onClose }) {
  const closeRef = useRef(null)
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow }
  }, [onClose])

  const { c0_mg_l: c0, limit_mg_l: limit, tau_std_hours: std, removal, eta3_required: e3r } = data
  const r = data.by_reactor[reactor]
  const k = r.k_per_day
  const cur = r.tau_current_hours
  const atStd = isAtStd(cur, std)
  const tauCurDays = cur / 24
  const e3c = data.eta3_current
  const tauReqDays = r.tau_required_hours / 24

  // Part A: every stage as the current run has it.
  const rows = []
  let c = c0
  for (let i = 0; i < 4; i++) {
    const eta = i === BIO ? e3c : removal[i]
    const out = c * (1 - eta)
    const name = stages[i]?.stage ?? `Stage ${i + 1}`
    const unit = stages[i]?.unit ?? ''
    rows.push({ i, name, unit: unit === name || unit === 'not present' ? '' : unit, present: stages[i]?.present ?? true, eta, cin: c, out })
    c = out
  }
  const effCur = rows[3].out
  const passCur = data.passes_current
  const c2 = data.bod_into_biological_mg_l
  const e4 = removal[3]

  // Part B check: stage 3 at the required time, then stage 4.
  const c3req = c2 * (1 - e3r)
  const c4req = c3req * (1 - e4)
  const [showMath, setShowMath] = useState(false)
  const p1 = (x) => `${(x * 100).toFixed(1)}%`
  const working = rows.filter((row) => row.eta > 0)
  const lastWorking = working.length ? working[working.length - 1].i : -1
  const skipped = rows.filter((row) => row.eta === 0)
  const skippedText = skipped.length === 1 ? `Stage ${skipped[0].i + 1}`
    : `Stages ${skipped.slice(0, -1).map((s) => s.i + 1).join(', ')} and ${skipped[skipped.length - 1].i + 1}`
  // Stage 3 must leave this much so that stage 4 (if any) brings it to the limit.
  const target3 = limit / (1 - e4)
  // The share k is set from: the user's stage 3 at the 24 h standard, or Baliwag's measured 93.6%.
  const kEta = own ? e3c : BALIWAG_ETA3

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#03111a]/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="rt-title"
        className="glass relative max-h-[88vh] w-full max-w-[760px] overflow-y-auto px-8 py-7 sm:px-10"
        style={{ background: 'linear-gradient(150deg, rgba(24,58,70,0.96), rgba(9,30,40,0.97))' }}>
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Close"
          className="glass-pill absolute right-5 top-5 grid h-9 w-9 place-items-center text-[16px] text-haze transition-colors hover:text-mist">✕</button>

        <header className="pr-12">
          <span className="kicker">How is this computed?</span>
          <h2 id="rt-title" className="mt-2 font-serif text-[26px] leading-tight text-mist">How many hours does the tank need?</h2>
          <p className="mt-2 text-[13px] text-haze">
            Baliwag · {TANK[reactor]} · raw septage {fmt(c0, 0)} mg/L · limit {fmt(limit, 0)} mg/L
          </p>
        </header>

        {/* ---------------- Plain version ---------------- */}
        <Section n="1" title={`What happens now, with ${f1(cur)} hours in the tank`}>
          <table className="w-full text-[13.5px] tabular-nums">
            <thead>
              <tr className="text-left text-[12px] text-faint">
                <th className="pb-2 font-normal">Step</th>
                <th className="pb-2 text-right font-normal">BOD after it</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-white/10">
                <td className="py-2 text-haze">Raw septage</td>
                <td className="py-2 text-right text-mist">{f1(c0)} mg/L</td>
              </tr>
              {working.map((row) => (
                <tr key={row.i} className="border-t border-white/10">
                  <td className="py-2 text-haze">
                    Stage {row.i + 1}, {plainName(row)} (removes {p1(row.eta)}{row.i === BIO ? ` in ${f1(cur)} h` : ''})
                  </td>
                  <td className={`py-2 text-right ${row.i === lastWorking ? 'font-semibold' : ''} text-mist`}>{f1(row.out)} mg/L</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[13.5px] leading-relaxed text-haze">
            {f1(effCur)} mg/L is {passCur ? 'within' : 'above'} the {fmt(limit, 0)} mg/L limit, so it <span className={passCur ? 'text-pass' : 'text-fail'}>{passCur ? 'passes' : 'fails'}</span>.
            {skipped.length > 0 && <> {skippedText} remove nothing here, so {skipped.length > 1 ? 'they change' : 'it changes'} nothing.</>}
          </p>
        </Section>

        {!data.needs_biological ? (
          <Section n="2" title="How much the bacteria tank must remove">
            <p className="text-[13.5px] leading-relaxed text-haze">
              The other stages alone already bring this septage under the limit, so the tank needs no extra time.
            </p>
          </Section>
        ) : (
          <>
            <Section n="2" title="How much the bacteria tank must remove">
              <p className="text-[13.5px] leading-relaxed text-haze">
                To bring {f1(c2)} mg/L down to {f1(target3)} mg/L{e4 > 0 ? <> (stage 4 then takes it to {fmt(limit, 0)})</> : ''}, stage 3
                must remove <strong className="text-mist">{p1(e3r)}</strong> instead of {p1(e3c)}.
              </p>
            </Section>

            <Section n="3" title="How many hours that takes">
              <p className="text-[13.5px] leading-relaxed text-haze">
                {own ? 'With your setting, the' : 'Baliwag\u2019s'} bacteria remove {p1(e3c)} in {f1(cur)} hours.
                To remove {p1(e3r)}, they need <strong className="text-mist">{f1(r.tau_required_hours)} hours</strong>,
                which is <strong className="text-mist">{f1(r.extra_hours)} hours more</strong>.
                The tank would need to be {f1(r.volume_required_m3)} m³ instead of {f1(flow * cur / 24)} m³.
              </p>
              {r.range !== 'within range' && (
                <p className="text-[12.5px] leading-relaxed text-faint">
                  This is {r.range === 'above range' ? 'longer' : 'shorter'} than the usual {data.tau_range_hours[0]} to {data.tau_range_hours[1]} hours for this kind of tank.
                </p>
              )}
              <p className="text-[13.5px] leading-relaxed text-haze">
                <span className="text-mist">Check:</span> {f1(c2)} mg/L through a {f1(r.tau_required_hours)}-hour tank comes out
                at {f1(c3req)} mg/L{e4 > 0 ? <>, and stage 4 takes it to {f1(c4req)} mg/L</> : ''}, so it just passes. <span className="text-pass">✓</span>
              </p>
            </Section>
          </>
        )}

        <button type="button" onClick={() => setShowMath((v) => !v)}
          className="mt-7 text-[12.5px] text-mist underline decoration-white/30 underline-offset-4 transition-colors hover:decoration-white/80">
          {showMath ? '▾ Hide the formulas' : '▸ Show the formulas'}
        </button>
        {showMath && (
          <div className="mt-5 flex flex-col gap-6">
            {/* Symbol key */}
            <div className="rounded-2xl bg-white/[0.04] px-5 py-4">
              <p className="mb-2 text-[12.5px] font-medium text-faint">What the symbols mean</p>
              <ul className="grid grid-cols-1 gap-x-6 gap-y-1 text-[13px] text-haze sm:grid-cols-2">
                <li><V v="C" /> = BOD, how dirty the water is (mg/L)</li>
                <li><V v="η" /> = share a stage removes (0.9364 means 93.64%)</li>
                <li><V v="k" /> = how fast the bacteria clean (per day)</li>
                <li><V v="τ" /> = time in the bacteria tank (days; hours ÷ 24)</li>
                <li><V v="Q" /> = flow, water treated per day (m³/day)</li>
                <li><V v="V" /> = tank size (m³)</li>
              </ul>
            </div>

            <Formula n="A" title="The rule for every stage"
              why="Each stage removes a share of the BOD that reaches it. What it does not remove goes on to the next stage.">
              <Eq><V v="C" s="out" /> = <V v="C" s="in" /> × (1 − <V v="η" />)</Eq>
              {working.map((row) => (
                <Eq key={row.i}>Stage {row.i + 1}: {f1(row.cin)} × (1 − {sh(row.eta)}) = <strong>{f1(row.out)} mg/L</strong></Eq>
              ))}
            </Formula>

            <Formula n="B" title="The bacteria speed, k"
              why={own
                ? `We know one thing about your stage 3: it removes ${p1(kEta)} in the ${std}-hour standard. k is the speed that gives exactly that.`
                : `We know one thing from Baliwag: its bacteria tank removes 93.6% (121 → 7.7 mg/L), and we assume it takes the ${std}-hour standard. k is the speed that gives exactly that.`}>
              {reactor === 'pfr' ? (
                <>
                  <Eq><V v="k" /> = −ln(1 − <V v="η" />) ÷ <V v="τ" /></Eq>
                  <Eq><V v="k" /> = −ln(1 − {sh(kEta)}) ÷ 1 = <strong>{k.toFixed(3)} per day</strong></Eq>
                </>
              ) : (
                <>
                  <Eq><V v="k" /> = <V v="η" /> ÷ [(1 − <V v="η" />) × <V v="τ" />]</Eq>
                  <Eq><V v="k" /> = {sh(kEta)} ÷ [{sh(1 - kEta)} × 1] = <strong>{k.toFixed(3)} per day</strong></Eq>
                </>
              )}
              <Sub>{std} hours = 1 day, which is why the time is written as 1.</Sub>
              {!atStd && (
                <>
                  <Sub>With this speed, your {f1(cur)} hours ({tauCurDays.toFixed(3)} days) give stage 3's share now:</Sub>
                  {reactor === 'pfr'
                    ? <Eq><V v="η" /> = 1 − e<sup>−<i>k</i><i>τ</i></sup> = 1 − e<sup>−{k.toFixed(3)} × {tauCurDays.toFixed(3)}</sup> = <strong>{sh(e3c)}</strong> ({p1(e3c)})</Eq>
                    : <Eq><V v="η" /> = (<V v="k" /> × <V v="τ" />) ÷ (1 + <V v="k" /> × <V v="τ" />) = ({k.toFixed(3)} × {tauCurDays.toFixed(3)}) ÷ (1 + {k.toFixed(3)} × {tauCurDays.toFixed(3)}) = <strong>{sh(e3c)}</strong> ({p1(e3c)})</Eq>}
                </>
              )}
            </Formula>

            {data.needs_biological && (
              <>
                <Formula n="C" title="The share stage 3 must remove"
                  why={e4 > 0
                    ? `The treated water must end at the ${fmt(limit, 0)} mg/L limit after stage 4, so stage 3 must leave ${f1(target3)} mg/L.`
                    : `The treated water must end at the ${fmt(limit, 0)} mg/L limit. Stage 3 receives ${f1(c2)} mg/L and must leave only ${fmt(limit, 0)}.`}>
                  {e4 > 0 ? (
                    <>
                      <Eq><V v="η" /> = 1 − limit ÷ [<V v="C" s="in" /> × (1 − <V v="η" s="4" />)]</Eq>
                      <Eq><V v="η" /> = 1 − {fmt(limit, 0)} ÷ [{f1(c2)} × (1 − {sh(e4)})] = <strong>{sh(e3r)}</strong> ({p1(e3r)})</Eq>
                    </>
                  ) : (
                    <>
                      <Eq><V v="η" /> = 1 − limit ÷ <V v="C" s="in" /></Eq>
                      <Eq><V v="η" /> = 1 − {fmt(limit, 0)} ÷ {f1(c2)} = <strong>{sh(e3r)}</strong> ({p1(e3r)})</Eq>
                    </>
                  )}
                </Formula>

                <Formula n="D" title="The time that gives this share"
                  why="The same bacteria formula as in B, turned around to give the time instead of the speed.">
                  {reactor === 'pfr' ? (
                    <>
                      <Eq><V v="τ" /> = −ln(1 − <V v="η" />) ÷ <V v="k" /></Eq>
                      <Eq><V v="τ" /> = −ln(1 − {sh(e3r)}) ÷ {k.toFixed(3)} = {tauReqDays.toFixed(3)} days</Eq>
                    </>
                  ) : (
                    <>
                      <Eq><V v="τ" /> = <V v="η" /> ÷ [(1 − <V v="η" />) × <V v="k" />]</Eq>
                      <Eq><V v="τ" /> = {sh(e3r)} ÷ [{sh(1 - e3r)} × {k.toFixed(3)}] = {tauReqDays.toFixed(3)} days</Eq>
                    </>
                  )}
                  <Eq>{tauReqDays.toFixed(3)} days × 24 = <strong>{f1(r.tau_required_hours)} hours</strong>, which is {f1(r.tau_required_hours)} − {f1(cur)} = <strong>{f1(r.extra_hours)} hours more</strong></Eq>
                </Formula>

                <Formula n="E" title="The tank size this needs"
                  why="A longer stay at the same flow needs a bigger tank.">
                  <Eq><V v="V" /> = <V v="Q" /> × <V v="τ" /></Eq>
                  <Eq><V v="V" /> = {fmt(flow, flow < 1 ? 3 : 0)} × {tauReqDays.toFixed(3)} = <strong>{f1(r.volume_required_m3)} m³</strong> (now {f1(flow * cur / 24)} m³)</Eq>
                </Formula>

                <Formula n="F" title="Check" why="Run stage 3 again at the new time, using the rule from A.">
                  <Eq>{f1(c2)} × (1 − {sh(e3r)}) = <strong>{f1(c3req)} mg/L</strong></Eq>
                  {e4 > 0 && <Eq>Stage 4: {f1(c3req)} × (1 − {sh(e4)}) = <strong>{f1(c4req)} mg/L</strong></Eq>}
                  <Result tone="pass">{f1(c4req)} mg/L ≤ {fmt(limit, 0)} mg/L: it just meets the limit.</Result>
                </Formula>
              </>
            )}
          </div>
        )}

        <footer className="mt-7 border-t border-white/10 pt-4 text-[11.5px] leading-relaxed text-faint">
          This is an estimate: it assumes the bacteria work like {own ? 'your stage-3 setting at the 24-hour standard' : 'Baliwag\u2019s measured tank'}, and that the other stages keep their shares.
        </footer>
      </div>
    </div>,
    document.body,
  )
}

function Section({ n, title, children }) {
  return (
    <section className="mt-7">
      <h3 className="mb-3 flex items-baseline gap-3">
        <span className="font-serif text-[22px] leading-none text-faint">{n}</span>
        <span className="text-[15px] font-medium text-mist">{title}</span>
      </h3>
      <div className="flex flex-col gap-3 pl-8">{children}</div>
    </section>
  )
}

function Step({ label, title, children }) {
  return (
    <li className="flex flex-col gap-1.5">
      <span className="text-[12.5px] font-medium text-faint">{label}. {title}</span>
      {children}
    </li>
  )
}

function Result({ tone, children }) {
  return (
    <p className={`font-serif text-[16px] tabular-nums ${tone === 'pass' ? 'text-pass' : 'text-fail'}`}>{children}</p>
  )
}

// Where each stage's share comes from.
const BALIWAG_ETA2 = 1 - 121 / 700
const BALIWAG_ETA3 = 1 - 7.7 / 121
function EtaLine({ row, reactor, k, std, cur, atStd, kinetic, own }) {
  const n = row.i + 1
  if (row.i === BIO) {
    const d = cur / 24
    const days = atStd ? fmt(d, 0) : d.toFixed(3)
    const typed = !kinetic && !atStd  // the user set the share directly
    return (
      <>
        {typed ? (
          <Sub>
            You set <V v="η" s="3" /> = {pc(row.eta)}. Stage 3's share depends on how long the septage stays in the tank,
            so this share is what a tank of <V v="τ" /> = {f1(cur)} h = {days} day gives:
          </Sub>
        ) : (
          <Sub>The share depends on how long the septage stays in the tank, <V v="τ" /> = {f1(cur)} h = {days} day{atStd ? '' : 's'}:</Sub>
        )}
        {reactor === 'pfr' ? (
          <Eq><V v="η" s="3" /> = 1 − e<sup>−<i>k</i><i>τ</i></sup> = 1 − e<sup>−{k.toFixed(3)} × {days}</sup> = {sh(row.eta)} ({pc(row.eta)})</Eq>
        ) : (
          <Eq><V v="η" s="3" /> = <i>kτ</i> / (1 + <i>kτ</i>) = ({k.toFixed(3)} × {days}) / (1 + {k.toFixed(3)} × {days}) = {sh(row.eta)} ({pc(row.eta)})</Eq>
        )}
        <Sub>
          {own
            ? <><V v="k" /> = {k.toFixed(3)} per day is set so that the {std} h tank gives the share you set ({pc(row.eta)}).</>
            : <><V v="k" /> = {k.toFixed(3)} per day is set so that {std} h reproduces Baliwag's measured biological removal
              (121 → 7.7 mg/L, 93.6 %).</>}
        </Sub>
      </>
    )
  }
  if (row.eta === 0) {
    return <Sub><V v="η" s={n} /> = 0: {!row.present || row.i === 0 || row.i === 3 ? 'Baliwag has no separate unit for this stage, so' : 'set to zero, so'} the BOD passes through unchanged.</Sub>
  }
  if (row.i === 1 && Math.abs(row.eta - BALIWAG_ETA2) < 1e-9) {
    return <Eq><V v="η" s="2" /> = 1 − 121 / 700 = {sh(row.eta)} ({pc(row.eta)}) <span className="font-sans text-[12.5px] text-faint"> · from Baliwag's measured 700 → 121 mg/L</span></Eq>
  }
  return <Eq><V v="η" s={n} /> = {sh(row.eta)} ({pc(row.eta)}) <span className="font-sans text-[12.5px] text-faint"> · your value</span></Eq>
}

// Short plain names for the table (the unit name when the plant has one).
const PLAIN = ['screening', 'solids separation', 'bacteria tank', 'polishing']
function plainName(row) { return PLAIN[row.i] }

function Formula({ n, title, why, children }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="flex items-baseline gap-3">
        <span className="font-serif text-[18px] leading-none text-faint">{n}</span>
        <span className="text-[14.5px] font-medium text-mist">{title}</span>
      </h3>
      <div className="flex flex-col gap-1.5 pl-7">
        <Sub>{why}</Sub>
        {children}
      </div>
    </section>
  )
}
