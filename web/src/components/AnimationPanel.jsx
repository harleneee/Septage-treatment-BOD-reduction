// The existing treatment-train animation (septage/animation.html, unchanged),
// shown inside a glass frame. Same behaviour as the Streamlit app: it plays the
// values from the last "Run simulation"; changing inputs shows a note to run again.
import { useEffect, useRef, useState } from 'react'
import { Play } from './Icons.jsx'

// Same height the Streamlit app uses (septage/animation.py, ANIMATION_HEIGHT).
const ANIMATION_HEIGHT = 640
// Narrowest width the animation was laid out for. On smaller screens (phones) the
// frame keeps this width and is scaled down to fit; the animation itself is unchanged.
const MIN_WIDTH = 900

function AnimationFrame({ run }) {
  const box = useRef(null)
  const [width, setWidth] = useState(MIN_WIDTH)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const scale = width < MIN_WIDTH ? width / MIN_WIDTH : 1
  return (
    <div ref={box} className="overflow-hidden rounded-[24px]" style={{ height: ANIMATION_HEIGHT * scale }}>
      <iframe key={run.id} title="Treatment train animation" srcDoc={run.html}
        sandbox="allow-scripts allow-same-origin"
        className="block origin-top-left border-0 bg-[#F5F3EE]"
        style={{ width: scale < 1 ? MIN_WIDTH : '100%', height: ANIMATION_HEIGHT, transform: scale < 1 ? `scale(${scale})` : undefined }} />
    </div>
  )
}

export default function AnimationPanel({ run, stale, onRun, running, error }) {
  return (
    <section aria-label="Treatment animation" className="glass overflow-hidden p-2.5">
      {run ? (
        <>
          {stale && (
            <p className="px-4 pb-2 pt-1.5 text-[12.5px] text-note">Inputs changed. Run the simulation again to animate the new values.</p>
          )}
          <AnimationFrame key={run.id} run={run} />
        </>
      ) : (
        <div className="grid place-items-center rounded-[24px] p-10 text-center" style={{ minHeight: 420 }}>
          <div className="max-w-sm">
            <h2 className="font-serif text-[30px] leading-tight text-mist">Watch the septage get treated</h2>
            <p className="mt-3 text-[14px] leading-relaxed text-haze">
              Set the inputs, then run the simulation. The truck delivers the septage and the animation follows it through each stage to the river.
            </p>
            <button type="button" onClick={onRun} disabled={running}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[14.5px] font-medium text-ink shadow-[0_10px_30px_rgba(0,20,30,.25)] transition-transform hover:-translate-y-0.5 disabled:opacity-70">
              <Play width={16} height={16} /> {running ? 'Preparing animation…' : 'Run simulation'}
            </button>
            {error && <p role="alert" className="mt-4 text-[12.5px] text-fail">{error}</p>}
          </div>
        </div>
      )}
    </section>
  )
}
