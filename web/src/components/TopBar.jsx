import { Check, Drop } from './Icons.jsx'

export default function TopBar({ presets, plant, custom, onPlant, onCustom, verified }) {
  return (
    <header className="flex flex-wrap items-center gap-3 px-1">
      <a href="/" className="mr-auto flex items-center gap-2.5 text-[19px] tracking-tight text-mist no-underline">
        <Drop width={22} height={22} /> <span className="font-serif">SeptiClear</span>
      </a>

      <nav aria-label="Preset plant" className="glass-pill order-last flex w-full gap-1 p-1 sm:order-none sm:w-auto">
        {presets.map((p) => {
          const active = !custom && p.plant === plant
          return (
            <button key={p.plant} type="button" onClick={() => onPlant(p.plant)} aria-pressed={active}
              className={`flex-1 rounded-full px-3 py-1.5 text-[13.5px] transition-colors sm:flex-none sm:px-4 ${
                active ? 'bg-white text-ink shadow' : 'text-haze hover:bg-white/10 hover:text-mist'}`}>
              {p.plant}
            </button>
          )
        })}
        <button type="button" onClick={onCustom} aria-pressed={custom}
          title="Manual values: type your own C₀, flow, limit and stage removals"
          className={`flex-1 rounded-full px-3 py-1.5 text-[13.5px] transition-colors sm:flex-none sm:px-4 ${
            custom ? 'bg-white text-ink shadow' : 'text-haze hover:bg-white/10 hover:text-mist'}`}>
          Custom
        </button>
      </nav>

      <div className="flex items-center gap-2 sm:ml-auto" title="Stage-by-stage loop matches the closed-form equation">
        <span className={`glass-pill flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] ${verified ? 'text-pass' : 'text-fail'}`}>
          <Check width={15} height={15} /> {verified ? 'Verified' : 'Check failed'}
        </span>
      </div>
    </header>
  )
}
