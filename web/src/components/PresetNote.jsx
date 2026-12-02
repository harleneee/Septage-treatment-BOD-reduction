// Note above the tabs: custom values, or a comparison preset that is not the
// paper's baseline (Singh and Maynilad get the same note).
export default function PresetNote({ preset, custom, baseline }) {
  let text = null
  if (custom) text = `Custom values (started from the ${preset.plant} preset). These are not a published dataset; choose a preset at the top to reload published values.`
  else if (preset.plant !== baseline) text = `${preset.plant} preset (${preset.type}, ${preset.source}), shown for comparison. The paper's results use ${baseline}.`
  if (!text) return null
  return <p className="glass-tile px-5 py-3 text-[13px] leading-relaxed text-haze">{text}</p>
}
