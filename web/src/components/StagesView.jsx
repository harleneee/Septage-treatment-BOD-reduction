// Stages view: BOD after each stage (linear scale, values labelled), the load
// removed per stage, and the full stage table.
import Panel from './Panel.jsx'
import DataTable from './DataTable.jsx'
import { HBarChart, VBarChart } from './Charts.jsx'
import { fmt, pct } from '../lib/format.js'

export default function StagesView({ result, inputs, plantLabel }) {
  const { stages, summary } = result
  const unitNote = (s) => (s.present ? (s.unit !== s.stage ? s.unit : null) : inputs.custom ? 'no removal' : 'not present')

  const profile = [{ label: 'Raw septage', value: inputs.c0, note: plantLabel }].concat(
    stages.map((s, i) => ({ label: `${i + 1}. ${s.stage}`, value: s.bod_out_mg_l, note: unitNote(s), dim: s.removal_fraction === 0 })),
  )
  const loads = [...stages]
    .map((s, i) => ({ label: `${i + 1}. ${s.stage}`, value: s.load_removed_kg_day, display: `${fmt(s.load_removed_kg_day)} kg/day`,
      dim: s.removal_fraction === 0 }))

  const columns = [
    { key: 'stage', label: 'Stage', render: (r) => (
      <span><span className="block">{r.stage}</span>{unitNote(r) && <span className="block text-[11.5px] text-faint">{unitNote(r)}</span>}</span>) },
    { key: 'removal_fraction', label: 'Removal', align: 'right', render: (r) => `${pct(r.removal_fraction)}%` },
    { key: 'bod_in_mg_l', label: 'BOD in (mg/L)', align: 'right', render: (r) => fmt(r.bod_in_mg_l) },
    { key: 'bod_out_mg_l', label: 'BOD out (mg/L)', align: 'right', render: (r) => fmt(r.bod_out_mg_l) },
    { key: 'bod_removed_mg_l', label: 'Removed (mg/L)', align: 'right', render: (r) => fmt(r.bod_removed_mg_l) },
    { key: 'load_removed_kg_day', label: 'Load removed (kg/day)', align: 'right', render: (r) => fmt(r.load_removed_kg_day) },
    { key: 'cumulative_removal_pct', label: 'Cumulative removal', align: 'right', render: (r) => `${fmt(r.cumulative_removal_pct)}%` },
  ]

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
      <Panel title="BOD after each stage"
        description={`Each stage removes a share of the BOD that reaches it: C out = C in × (1 − η). Final BOD ${fmt(summary.effluent_bod_mg_l)} mg/L against a limit of ${fmt(summary.limit_mg_l, 0)} mg/L.`}>
        <VBarChart items={profile} limit={summary.limit_mg_l} />
      </Panel>
        <Panel title="Load removed per stage"
          description={`Total BOD taken out each day at Q = ${fmt(inputs.flow)} m³/day.`}>
          <HBarChart items={loads} />
        </Panel>
      </div>
      <Panel tile title="Stage table" description="Unrounded values from the model, shown to two decimals.">
          <DataTable columns={columns} rows={stages.map((s) => ({ ...s, _dim: s.removal_fraction === 0 }))} caption="BOD at each treatment stage" />
      </Panel>
    </div>
  )
}

// BOD after each stage, as bars: raw septage, then the four fixed stages.
export function stageItems(result, inputs, plantLabel) {
  const note = (s) => (s.present ? (s.unit !== s.stage ? s.unit : null) : inputs.custom ? 'no removal' : 'not present')
  return [{ label: 'Raw septage', value: inputs.c0, note: plantLabel }].concat(
    result.stages.map((s, i) => ({ label: `${i + 1}. ${s.stage}`, value: s.bod_out_mg_l, note: note(s), dim: s.removal_fraction === 0 })),
  )
}

// Results tab: the one chart the Streamlit app shows, BOD along the treatment train.
export function BodProfile({ result, inputs, plantLabel }) {
  const { summary } = result
  return (
    <Panel title={`BOD along the treatment train, ${plantLabel}`}
      description={`Each stage removes a share of the BOD that reaches it: C out = C in × (1 − η). Final BOD ${fmt(summary.effluent_bod_mg_l)} mg/L against a limit of ${fmt(summary.limit_mg_l, 0)} mg/L.`}>
      <VBarChart items={stageItems(result, inputs, plantLabel)} limit={summary.limit_mg_l} />
    </Panel>
  )
}
