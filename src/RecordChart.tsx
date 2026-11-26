import { useEffect, useId, useRef, useState } from 'react'

export type ChartRecord = { id: string; date: string; value: number | null; detail?: string }

/** Pixel-sized plotting coordinates keep labels readable instead of scaling desktop SVG text. */
export function RecordChart({ records, label, unit, domain }: { records: ChartRecord[]; label: string; unit: string; domain?: [number, number] }) {
  const container = useRef<HTMLDivElement>(null)
  const id = useId()
  const [width, setWidth] = useState(320)
  const [selected, setSelected] = useState<number | null>(null)
  const [rows, setRows] = useState(30)
  useEffect(() => {
    const element = container.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 0) setWidth(entry.contentRect.width) })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const points = records.slice(-60)
  const values = points.flatMap(point => point.value === null ? [] : [point.value])
  const index = Math.max(0, Math.min(selected ?? points.length - 1, points.length - 1))
  const point = points[index]
  const min = values.length ? Math.min(...values) : 0
  const max = values.length ? Math.max(...values) : 1
  const spread = max - min || Math.max(1, max * 0.1)
  const low = domain?.[0] ?? Math.max(0, min - spread * .15)
  const high = domain?.[1] ?? max + spread * .15
  const left = 56, right = Math.max(left + 30, width - 20), top = 22, bottom = 176
  const times = points.map(p => new Date(p.date).getTime())
  const first = times[0], last = times.at(-1)
  const coordinates = points.map((p, i) => ({ ...p,
    x: points.length === 1 ? (left + right) / 2 : last !== first ? left + (times[i] - first) / (last! - first) * (right - left) : left + i / (points.length - 1) * (right - left),
    y: p.value === null ? null : bottom - (p.value - low) / (high - low) * (bottom - top),
  }))
  const segments: typeof coordinates[] = []
  for (const coordinate of coordinates) {
    if (coordinate.y === null) { segments.push([]); continue }
    if (!segments.length) segments.push([])
    segments[segments.length - 1].push(coordinate)
  }
  const dates = [...new Set([0, ...(width > 420 ? [Math.floor((points.length - 1) / 2)] : []), points.length - 1])].filter(i => i >= 0)
  const date = (value: string) => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  const number = (value: number) => Number(value.toFixed(2)).toLocaleString()
  return <div className="record-chart" ref={container}>
    <div className="record-chart-caption"><strong>{label}</strong><span>{unit} · {points.length} entries{records.length > 60 ? ' · latest 60 shown' : ''}</span></div>
    {values.length ? <>
      <svg viewBox={`0 0 ${width} 214`} role="img" aria-labelledby={id}>
        <title id={id}>{`${label}. ${unit}. Use the entry selector or data table for exact values. Missing entries are gaps.`}</title>
        {[0,1,2].map(step => { const value = high - step / 2 * (high - low), y = top + step / 2 * (bottom - top); return <g key={step}><line className="record-chart-grid" x1={left} x2={right} y1={y} y2={y}/><text x={left-8} y={y+4} textAnchor="end">{new Intl.NumberFormat(undefined,{notation:Math.abs(value)>=10000?'compact':'standard',maximumFractionDigits:1}).format(value)}</text></g> })}
        {segments.map((segment,i) => <polyline className="record-chart-line" key={i} points={segment.map(p=>`${p.x},${p.y}`).join(' ')}/>)}
        {coordinates.map((p,i)=>p.y===null?null:<circle key={p.id} className={i===index?'record-chart-point selected':'record-chart-point'} cx={p.x} cy={p.y} r={i===index?5:3}><title>{`${date(p.date)} · ${number(p.value!)} ${unit}`}</title></circle>)}
        {dates.map(i=><text key={i} x={coordinates[i].x} y={202} textAnchor={i===0?'start':i===points.length-1?'end':'middle'}>{new Date(points[i].date).toLocaleDateString(undefined,{month:'short',day:'numeric'})}</text>)}
      </svg>
      <div className="record-chart-readout" aria-live="polite"><time>{date(point.date)}</time><strong>{point.value === null ? 'No record' : `${number(point.value)} ${unit}`}</strong>{point.detail && <span>{point.detail}</span>}</div>
      {points.length>1 && <label className="record-chart-selector">Explore entries<input aria-label={`${label}: select recorded entry`} type="range" min={0} max={points.length-1} value={index} aria-valuetext={`${date(point.date)}: ${point.value === null ? 'No record' : `${number(point.value)} ${unit}`}`} onChange={event=>setSelected(Number(event.currentTarget.value))}/></label>}
      {points.length===1 && <p className="performance-note">One recorded value. Another comparable entry is needed for a trend.</p>}
    </> : <p className="performance-empty">No recorded values for this metric in this period. Missing values are not zero.</p>}
    {records.length>0 && <details className="gym-disclosure record-chart-data"><summary>Recorded data · {records.length} entries</summary><div className="record-chart-table"><table><caption>{label} ({unit})</caption><thead><tr><th scope="col">Date</th><th scope="col">Recorded value</th></tr></thead><tbody>{[...records].reverse().slice(0,rows).map(p=><tr key={p.id}><th scope="row">{date(p.date)}</th><td>{p.value===null?'No record':`${number(p.value)} ${unit}`}{p.detail && <small>{p.detail}</small>}</td></tr>)}</tbody></table></div>{records.length>rows && <button type="button" className="button-secondary" onClick={()=>setRows(rows+30)}>Show 30 more</button>}</details>}
  </div>
}
