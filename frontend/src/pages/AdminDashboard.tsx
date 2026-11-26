import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw, ShieldCheck } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner } from '../components/ui';
import { WorkflowBoard } from '../components/WorkflowBoard';
import { DemoShowcase } from '../components/DemoShowcase';
import { Breakdown, TrendChart } from '../components/AdminCharts';
import type { AdminConfig, Analytics } from '../types/admin';

export default function AdminDashboard() {
  const [days, setDays] = useState(30);
  const resource = useResource<Analytics>(`/analytics/overview?days=${days}`, { pollMs: 3000 });
  useEffect(() => { window.addEventListener('shinrai:demo-loaded', resource.refresh); return () => window.removeEventListener('shinrai:demo-loaded', resource.refresh); }, [resource.refresh]);
  const config = useResource<AdminConfig>('/admin/config'); const data = resource.data;
  function departmentFilter(name: string) { if (name === 'Unassigned') return 'department=unassigned'; const id = config.data?.departments.find(item => item.name === name)?._id; return id ? `department=${id}` : null; }
  return <>
    <div className="page-title"><div><span className="eyebrow muted">CITY OPERATIONS / ADMINISTRATOR</span><h1>Every issue. A clear next step.</h1><p>Track responsibility, review the evidence, and verify the outcome.</p></div><button className="btn btn-secondary btn-small" onClick={resource.refresh} disabled={resource.fetching}><RefreshCw size={15} />Refresh</button></div>
    <div className="release-links staff-actions"><Link className="btn btn-primary btn-small" to="/admin/directory#add-officer">Add officer</Link><Link to="/admin/directory">Manage officers</Link><Link to="/admin/complaints">All saved complaints</Link></div><WorkflowBoard /><DemoShowcase /><div className="release-links"><Link to="/admin/map">Explore issue map</Link><Link to="/admin/notifications">View notifications</Link><Link to="/admin/cctv">Review traffic video</Link></div>{resource.error && <ErrorPanel message={resource.error} retry={resource.refresh} />}
    {resource.loading ? <Spinner label="Loading city operations…" /> : data && <>
      <div className="admin-live"><span className="status-dot" />{resource.error ? 'Showing last received data' : 'Connected to saved complaint records'}<small>Updates every 3 seconds · Last received {new Date(data.generatedAt).toLocaleTimeString('en-IN')}</small></div>
      <div className="admin-metrics">{[
        ['Total issues', data.stats.total, 'Independent issue records', '/admin/complaints'],
        ['Open issues', data.stats.open, 'Across all unfinished stages', '/admin/complaints?status=OPEN'],
        ['Resolved issues', data.stats.resolved, 'Officer resolutions and verified closures', '/admin/complaints?status=RESOLVED'],
        ['High priority', data.stats.highPriority, 'Open issues needing attention', '/admin/complaints?priority=HIGH&status=OPEN&sort=priority'],
        ['Average resolution', data.stats.averageResolutionHours === null ? '—' : `${data.stats.averageResolutionHours} h`, `${data.stats.resolutionSample} closures with valid timestamps`, ''],
        ['SLA compliance', data.stats.slaCompliance === null ? '—' : `${data.stats.slaCompliance}%`, `${data.stats.slaMet} on time / ${data.stats.slaEligible} eligible closures`, '/admin/sla'],
      ].map(([label, value, note, href]) => <article className="stat-card" key={label}><div><span>{label}</span></div><strong>{value}</strong><small>{note}</small>{href && <Link className="metric-link" to={String(href)} aria-label={`View ${label}`}><ArrowRight size={16} /></Link>}</article>)}</div>
      <div className="admin-attention"><Link to="/admin/verification"><ShieldCheck size={23} /><span><strong>{data.stats.awaitingVerification} awaiting verification</strong><small>Review before and after evidence</small></span><ArrowRight size={19} /></Link><Link to="/admin/complaints?sla=breached&sort=sla"><span className="attention-number">{data.stats.breached}</span><span><strong>Open SLA breaches</strong><small>Review delays and mark escalations</small></span><ArrowRight size={19} /></Link></div>
      <section className="panel admin-panel"><div className="panel-heading"><div><span className="eyebrow muted">FLOW OF WORK</span><h2>Issue activity</h2></div><select aria-label="Trend period" value={days} onChange={event => setDays(Number(event.target.value))}>{[7, 30, 90].map(count => <option value={count} key={count}>Last {count} days</option>)}</select></div><TrendChart rows={data.trend} /></section>
      <p className="admin-scope">Totals and breakdowns cover all time. The period selector applies to activity only. Linked reports are counted under their parent issue. Dates use India Standard Time.</p>
      <div className="admin-chart-grid"><Breakdown title="By category" rows={data.categories} filter={name => `category=${encodeURIComponent(name)}`} /><Breakdown title="By department" rows={data.departments} filter={departmentFilter} /><Breakdown title="By priority" rows={data.priorities} filter={name => ['HIGH', 'MEDIUM', 'LOW'].includes(name) ? `priority=${name}` : null} /><Breakdown title="By status" rows={data.statuses} filter={name => `status=${name}`} /></div>
      <details className="panel admin-panel metrics-explainer"><summary>How these metrics are calculated</summary><p>Resolution time runs from citizen submission to resolution. The average includes only resolved issues with valid timestamps. SLA compliance is the share of eligible issues resolved on or before their deadline; closures without a deadline are excluded. A dash means there are no eligible records yet. Open breaches are tracked separately.</p></details>
    </>}
  </>;
}
