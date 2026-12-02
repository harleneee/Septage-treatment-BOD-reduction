// The two tabs, matching the Streamlit app: Simulation and Results.
export const TABS = [
  { id: 'simulation', label: 'Simulation' },
  { id: 'results', label: 'Results' },
]

export default function Tabs({ tab, onTab }) {
  return (
    <div role="tablist" aria-label="Sections" className="glass-pill inline-flex gap-1 self-start p-1">
      {TABS.map((t) => {
        const active = t.id === tab
        return (
          <button key={t.id} id={`tab-${t.id}`} role="tab" type="button" aria-selected={active} aria-controls={`panel-${t.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onTab(t.id)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
              const i = TABS.findIndex((x) => x.id === tab)
              const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]
              onTab(next.id); document.getElementById(`tab-${next.id}`)?.focus()
            }}
            className={`rounded-full px-5 py-2 text-[14px] transition-colors ${active ? 'bg-white text-ink shadow' : 'text-haze hover:bg-white/10 hover:text-mist'}`}>
            {t.label}
          </button>
        )
      })}
    </div>
  )
}
