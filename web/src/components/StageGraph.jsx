// BOD after each stage on the Simulation tab. Before the first run it is the main
// panel; after a run the truck animation takes its place and
// this graph sits below it at a smaller size.
import { VBarChart } from './Charts.jsx'
import { stageItems } from './StagesView.jsx'

export default function StageGraph({ result, inputs, plantLabel, compact, error }) {
  const items = stageItems(result, inputs, plantLabel)
  if (compact) {
    return (
      <section aria-label="BOD after each stage" className="glass-tile flex min-w-0 flex-col gap-3 px-6 py-5">
        <h2 className="text-[14px] text-mist">BOD after each stage</h2>
        <VBarChart items={items} limit={result.summary.limit_mg_l} height={130} />
      </section>
    )
  }
  return (
    <section aria-label="BOD after each stage" className="glass flex min-w-0 flex-col gap-4 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-[60ch]">
          <h2 className="font-serif text-[24px] leading-tight text-mist">BOD after each stage</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-haze">
            Each stage removes a share of the BOD that reaches it. Run the simulation to watch the truck carry this septage through the plant.
          </p>
        </div>
      </header>
      {error && <p role="alert" className="text-[12.5px] text-fail">{error}</p>}
      <VBarChart items={items} limit={result.summary.limit_mg_l} height={300} />
    </section>
  )
}
