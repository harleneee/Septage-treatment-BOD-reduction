// Compact table for the glass panels. columns: [{ key, label, align, render }]
export default function DataTable({ columns, rows, caption }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-[13px]">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col"
                className={`border-b border-white/18 px-3 pb-2 font-medium text-faint ${c.align === 'right' ? 'text-right' : 'text-left'}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={`border-b border-white/8 last:border-0 ${r._dim ? 'opacity-50' : ''}`}>
              {columns.map((c) => (
                <td key={c.key} className={`px-3 py-2.5 text-mist ${c.align === 'right' ? 'text-right tabular-nums whitespace-nowrap' : 'min-w-[200px]'}`}>
                  {c.render ? c.render(r) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
