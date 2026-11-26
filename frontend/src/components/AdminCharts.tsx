import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Analytics, Series } from '../types/admin';
import { statusLabel } from '../types/complaints';

export function Breakdown({ title, rows, filter }: { title: string; rows: Series[]; filter?: (name: string) => string | null }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return <section className="panel admin-panel chart-panel"><div className="panel-heading"><h2>{title}</h2><small>{total} issues</small></div>
    {rows.length ? <ul className="chart-bars">{rows.map((row, index) => <li key={row.name} className="chart-bar-row">
      {filter?.(row.name) ? <Link to={`/admin/complaints?${filter(row.name)}`}><span>{statusLabel(row.name)}</span><strong>{row.count}</strong></Link> : <div><span>{statusLabel(row.name)}</span><strong>{row.count}</strong></div>}
      <div className="chart-bar-track" aria-hidden="true"><span style={{ width: `${100 * row.count / Math.max(...rows.map(item => item.count))}%`, background: ['var(--terracotta)', 'var(--earth)', 'var(--olive)', 'var(--secondary)'][index % 4] }} /></div>
    </li>)}</ul> : <p className="chart-empty">No independent issues recorded yet.</p>}
  </section>;
}

export function TrendChart({ rows }: { rows: Analytics['trend'] }) {
  const [selected, setSelected] = useState<number | null>(null); const titleId = useId();
  const container = useRef<HTMLDivElement>(null); const [width, setWidth] = useState(780);
  useEffect(() => { const element = container.current; if (!element) return; const observer = new ResizeObserver(() => setWidth(Math.max(260, element.clientWidth))); observer.observe(element); return () => observer.disconnect(); }, []);
  const height = 235, left = 42, right = 18, top = 20, bottom = 32;
  const max = Math.max(1, ...rows.flatMap(row => [row.submitted, row.resolved]));
  const x = (index: number) => left + index * (width - left - right) / Math.max(1, rows.length - 1);
  const y = (count: number) => height - bottom - count * (height - top - bottom) / max;
  const active = selected === null ? null : rows[selected];
  return <div className="trend-chart" ref={container}>
    <div className="chart-legend"><span><i />Submitted</span><span><i />Verified resolved</span></div>
    <svg viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={titleId}>
      <title id={titleId}>Daily independent issues submitted and verified resolved in India Standard Time. Focus a date to read its counts.</title>
      {[0, .5, 1].map(fraction => <g key={fraction}><line x1={left} x2={width - right} y1={y(max * fraction)} y2={y(max * fraction)} stroke="var(--rule)" strokeDasharray="3 5" /><text x={left - 10} y={y(max * fraction) + 4} textAnchor="end" fill="var(--secondary)" fontSize="11">{Number((max * fraction).toFixed(1))}</text></g>)}
      {(['submitted', 'resolved'] as const).map((series, index) => <polyline key={series} points={rows.map((row, i) => `${x(i)},${y(row[series])}`).join(' ')} fill="none" stroke={index ? 'var(--olive)' : 'var(--terracotta)'} strokeWidth="2.5" strokeDasharray={index ? '5 3' : undefined} />)}
      {rows.map((row, index) => <g key={row.date} tabIndex={0} role="button" aria-label={`${row.date}: ${row.submitted} submitted, ${row.resolved} verified resolved`} onFocus={() => setSelected(index)} onBlur={() => setSelected(null)} onMouseEnter={() => setSelected(index)} onMouseLeave={() => setSelected(null)} onClick={() => setSelected(index)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(index); } }}>
        <rect x={Math.max(left, x(index) - (width - left - right) / rows.length / 2)} y={top} width={(width - left - right) / rows.length / (index === 0 || index === rows.length - 1 ? 2 : 1)} height={height - top - bottom} fill="transparent" />
        <circle cx={x(index)} cy={y(row.submitted)} r={selected === index ? 5 : rows.length <= 30 ? 3 : 1.5} fill="var(--terracotta)" />
        {selected === index && <circle cx={x(index)} cy={y(row.resolved)} r="5" fill="var(--olive)" />}
      </g>)}
      {[0, Math.floor(rows.length / 2), rows.length - 1].map(index => <text key={index} x={x(index)} y={height - 7} textAnchor={index === 0 ? 'start' : index === rows.length - 1 ? 'end' : 'middle'} fill="var(--secondary)" fontSize="11">{rows[index].date.slice(5)}</text>)}
    </svg>
    <p className="chart-readout" aria-live="polite">{active ? `${active.date} · ${active.submitted} submitted · ${active.resolved} verified resolved` : 'Point to or focus a date to see the exact counts.'}</p>
    <details className="chart-data"><summary>View daily data</summary><div className="table-scroll"><table><thead><tr><th>Date (IST)</th><th>Submitted</th><th>Verified resolved</th></tr></thead><tbody>{rows.map(row => <tr key={row.date}><td>{row.date}</td><td>{row.submitted}</td><td>{row.resolved}</td></tr>)}</tbody></table></div></details>
  </div>;
}
