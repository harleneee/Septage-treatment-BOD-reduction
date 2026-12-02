// Small glass form controls shared by the inputs panel.
import { useEffect, useId, useState } from 'react'
import { Info } from './Icons.jsx'

// Small (i) button that shows where a value comes from, on hover or keyboard focus.
// The note is positioned against the nearest `relative` field or row, so it never
// runs off the panel.
const TIP_PLACE = { row: 'left-0 right-0', left: 'left-0 w-64 max-w-[calc(100vw-3rem)]', right: 'right-0 w-64 max-w-[calc(100vw-3rem)]' }
export function SourceTip({ text, label, place = 'left' }) {
  if (!text) return null
  return (
    <>
      <button type="button" aria-label={`Source for ${label}: ${text}`}
        className="peer shrink-0 rounded-full p-0.5 text-faint transition-colors hover:text-mist focus-visible:text-mist">
        <Info width={13} height={13} />
      </button>
      <span aria-hidden="true"
        className={`pointer-events-none invisible absolute bottom-full z-30 mb-1.5 rounded-xl border border-white/15 bg-[#0b2230]/95 px-3 py-2 text-left text-[11.5px] font-normal normal-case leading-snug tracking-normal text-mist opacity-0 shadow-[0_12px_30px_rgba(0,10,18,.45)] transition-opacity peer-hover:visible peer-hover:opacity-100 peer-focus-visible:visible peer-focus-visible:opacity-100 ${TIP_PLACE[place]}`}>
        {text}
      </span>
    </>
  )
}

export function NumberField({ label, unit, value, onChange, min = 0, step = 1, hint, tip, tipPlace }) {
  // Local text state so typing "2." or clearing the box doesn't fight the parent.
  const [text, setText] = useState(String(value))
  const id = useId()
  useEffect(() => { setText(String(value)) }, [value])
  const commit = (raw) => {
    const n = parseFloat(raw)
    if (Number.isFinite(n) && n >= min) onChange(n)
    else setText(String(value))
  }
  return (
    <div className="relative">
      <span className="flex items-center gap-1"><span className="eyebrow" id={id}>{label}</span><SourceTip text={tip} label={label} place={tipPlace} /></span>
      <span className="mt-1.5 flex items-baseline gap-2 rounded-2xl border border-white/15 bg-white/[.06] px-3.5 py-2 focus-within:border-white/45">
        <input type="number" inputMode="decimal" aria-labelledby={id} className="bare w-full bg-transparent font-serif text-[22px] text-mist outline-none"
          value={text} min={min} step={step}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget.value) }} />
        <span className="shrink-0 text-[12px] text-faint">{unit}</span>
      </span>
      {hint && <span className="mt-1 block text-[11px] leading-snug text-faint">{hint}</span>}
    </div>
  )
}

// Small box for typing an exact value next to a slider (commits on blur or Enter).
function ValueBox({ value, onChange, min, max, suffix, label, digits = 2 }) {
  const [text, setText] = useState(value.toFixed(digits))
  useEffect(() => { setText(value.toFixed(digits)) }, [value, digits])
  const commit = (raw) => {
    const n = parseFloat(raw)
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)))
    else setText(value.toFixed(digits))
  }
  return (
    <span className="flex items-baseline gap-1 rounded-xl border border-white/15 bg-white/[.06] px-2 py-0.5 focus-within:border-white/45">
      <input type="number" inputMode="decimal" aria-label={label} className="bare w-[62px] bg-transparent text-right font-serif text-[16px] tabular-nums text-mist outline-none"
        value={text} step="0.01" min={min} max={max}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget.value) }} />
      <span className="text-[12px] text-faint">{suffix}</span>
    </span>
  )
}

export function Slider({ label, sub, value, onChange, min, max, step, display, disabled, typeable, suffix = '%', tip }) {
  const fill = ((value - min) / (max - min)) * 100
  return (
    <div className="relative">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="flex items-center gap-1 text-[13px] text-mist"><span className={`truncate ${disabled ? 'opacity-60' : ''}`}>{label}</span><SourceTip text={tip} label={label} place="row" /></span>
          {sub && <span className={`block truncate text-[11px] text-faint ${disabled ? 'opacity-60' : ''}`}>{sub}</span>}
        </span>
        {typeable && !disabled
          ? <ValueBox value={value} onChange={onChange} min={min} max={max} suffix={suffix} label={`${label}, exact value`} />
          : <span className={`shrink-0 font-serif text-[17px] tabular-nums text-mist ${disabled ? 'opacity-60' : ''}`}>{display}</span>}
      </div>
      <input type="range" aria-label={label} className={`slim mt-1 ${disabled ? 'opacity-60' : ''}`} style={{ '--fill': `${fill}%` }}
        min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))} />
    </div>
  )
}

export function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      <span className="text-[13px] text-mist">{label}</span>
      <span className="relative inline-flex">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-6 w-11 rounded-full border border-white/25 bg-white/10 transition-colors peer-checked:bg-white/80 peer-focus-visible:outline-2 peer-focus-visible:outline-white" />
        <span className="absolute left-1 top-1 h-4 w-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 peer-checked:bg-ink" />
      </span>
    </label>
  )
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="glass-pill flex p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-full px-3 py-1 text-[12.5px] transition-colors ${
            value === o.value ? 'bg-white text-ink' : 'text-haze hover:text-mist'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
