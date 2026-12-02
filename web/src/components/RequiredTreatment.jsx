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
          <div className="opacity-90">
        {/* ---------------- Part A ---------------- */}
        <Section n="1" title={atStd ? `Run every stage at the ${std}-hour standard` : 'Run every stage as you set it'}>
          <Sub>
            Every stage uses the same rule: the BOD leaving a stage is the BOD entering it times (1 − <V v="η" />),
            where <V v="η" /> is the share of BOD that stage removes.
          </Sub>
          <Eq><V v="C" s="i" /> = <V v="C" s="i−1" /> (1 − <V v="η" s="i" />)</Eq>
          <p className="mt-1 text-[13px] text-haze">
            Raw septage entering the plant: <span className="font-serif text-[15px] text-mist"><V v="C" s="0" /> = {f1(c0)} mg/L</span>
          </p>
          <ol className="flex flex-col">
            {rows.map((row) => (
              <li key={row.i} className={`flex flex-col gap-1.5 border-t border-white/10 py-4 ${row.i === BIO ? '-mx-4 rounded-2xl border-transparent bg-white/[0.05] px-4' : ''}`}>
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[13.5px] font-medium text-mist">
                    Stage {row.i + 1} · {row.name}
                    {row.unit && <span className="ml-2 text-[12px] font-normal text-faint">({row.unit})</span>}
                  </span>
                </div>
                <EtaLine row={row} reactor={reactor} k={k} std={std} cur={cur} atStd={atStd} kinetic={kinetic} own={own} />
                <Eq>
                  <V v="C" s={row.i + 1} /> = <V v="C" s={row.i} /> (1 − <V v="η" s={row.i + 1} />) = {f1(row.cin)} × (1 − {sh(row.eta)}) = <strong className="whitespace-nowrap">{f1(row.out)} mg/L</strong>
                </Eq>
              </li>
            ))}
          </ol>
          <Result tone={passCur ? 'pass' : 'fail'}>
            Treated water <V v="C" s="eff" /> = <V v="C" s="4" /> = {f1(effCur)} mg/L {passCur ? '≤' : '>'} {fmt(limit, 0)} mg/L: {passCur ? 'passes' : 'fails'} at {f1(cur)} h.
          </Result>
        </Section>

        {/* ---------------- Part B ---------------- */}
        <Section n="2" title="Find the stage-3 time that just meets the limit">
          {!data.needs_biological ? (
            <Sub>
              Without stage 3, the other stages already bring the septage to {f1(c0 * removal.reduce((a, e, i) => (i === BIO ? a : a * (1 - e)), 1))} mg/L,
              which is within the limit, so stage 3 needs no time.
            </Sub>
          ) : (
            <ol className="flex flex-col gap-5">
              <Step label="a" title="Share stage 3 must remove">
                <Sub>The other stages stay the same, so stage 3 still receives {f1(c2)} mg/L{e4 > 0 ? ', and stage 4 still removes its share after it' : ''}.</Sub>
                {e4 > 0 ? (
                  <Eq><V v="η" s="3" /> = 1 − <V v="C" s="std" /> / [<V v="C" s="2" />(1 − <V v="η" s="4" />)] = 1 − {fmt(limit, 0)} / [{f1(c2)} × (1 − {sh(e4)})] = <strong>{sh(e3r)}</strong> ({pc(e3r)})</Eq>
                ) : (
                  <Eq><V v="η" s="3" /> = 1 − <V v="C" s="std" /> / <V v="C" s="2" /> = 1 − {fmt(limit, 0)} / {f1(c2)} = <strong>{sh(e3r)}</strong> ({pc(e3r)})</Eq>
                )}
                <Sub>Right now (at {f1(cur)} h) it removes {pc(e3c)}.</Sub>
              </Step>
              <Step label="b" title="Time that gives this share">
                <Sub>The stage-3 formula, solved for <V v="τ" />:</Sub>
                {reactor === 'pfr' ? (
                  <Eq><V v="τ" /> = −ln(1 − <V v="η" s="3" />) / <V v="k" /> = −ln({sh(1 - e3r)}) / {k.toFixed(3)} = {tauReqDays.toFixed(3)} days</Eq>
                ) : (
                  <Eq><V v="τ" /> = <V v="η" s="3" /> / [(1 − <V v="η" s="3" />) <V v="k" />] = {sh(e3r)} / ({sh(1 - e3r)} × {k.toFixed(3)}) = {tauReqDays.toFixed(3)} days</Eq>
                )}
                <Eq>{tauReqDays.toFixed(3)} days × 24 = <strong>{f1(r.tau_required_hours)} h</strong></Eq>
              </Step>
              <Step label="c" title={atStd ? `Compared with the ${std}-hour standard` : 'Compared with your stage 3'}>
                {r.extra_hours > 0 ? (
                  <Eq>{f1(r.tau_required_hours)} h − {f1(cur)} h = <strong>+{f1(r.extra_hours)} h</strong> more</Eq>
                ) : (
                  <Eq>{f1(cur)} h − {f1(r.tau_required_hours)} h = <strong>{f1(-r.extra_hours)} h</strong> to spare</Eq>
                )}
                {!atStd && (
                  <Sub>
                    Against the {std} h design time: {r.tau_required_hours <= std
                      ? `${f1(r.tau_required_hours)} h ≤ ${std} h, so a standard ${std}-hour tank would pass.`
                      : `${f1(r.tau_required_hours)} h > ${std} h, so even a standard tank needs ${f1(r.extra_vs_std_hours)} h more.`}
                  </Sub>
                )}
                <Sub>
                  Tank volume <V v="V" /> = <V v="Q" /> × <V v="τ" /> = {fmt(flow, flow < 1 ? 3 : 0)} × {tauReqDays.toFixed(3)} = {f1(r.volume_required_m3)} m³
                  ({f1(flow * std / 24)} m³ at {std} h). {r.range === 'within range'
                    ? `This is within the typical ${data.tau_range_hours[0]}–${data.tau_range_hours[1]} h range.`
                    : `This is ${r.range === 'above range' ? 'above' : 'below'} the typical ${data.tau_range_hours[0]}–${data.tau_range_hours[1]} h range.`}
                </Sub>
              </Step>
            </ol>
          )}
        </Section>

        {/* ---------------- Check ---------------- */}
        {data.needs_biological && (
          <Section n="3" title="Check">
            <Eq>Stage 3 at {f1(r.tau_required_hours)} h: {f1(c2)} × (1 − {sh(e3r)}) = {f1(c3req)} mg/L</Eq>
            {e4 > 0 && <Eq>Stage 4: {f1(c3req)} × (1 − {sh(e4)}) = {f1(c4req)} mg/L</Eq>}
            <Result tone="pass">{f1(c4req)} mg/L ≤ {fmt(limit, 0)} mg/L: just meets the limit.</Result>
          </Section>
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
