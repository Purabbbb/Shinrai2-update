import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import type { AdminConfig, Analytics, SlaRule } from '../types/admin';

function RuleEditor({ initial, refresh }: { initial: SlaRule; refresh: () => void }) {
  const [rule, setRule] = useState(initial); const [hours, setHours] = useState(String(initial.hours)); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const toast = useToast();
  return <form className="sla-editor" onSubmit={event => { event.preventDefault(); setBusy(true); setError(''); void api<{ rule: SlaRule }>('/admin/sla-rules', { method: 'POST', body: JSON.stringify({ priority: rule.priority, hours: Number(hours), expectedVersion: rule.version }) }).then(result => { setRule(result.rule); setHours(String(result.rule.hours)); toast(`${rule.priority} priority SLA saved.`); }).catch(failure => setError((failure as Error).message)).finally(() => setBusy(false)); }}>
    <span className={`urgency-pill ${rule.priority.toLowerCase()}`}>{rule.priority}</span><label htmlFor={`sla-${rule.priority}`}>Target hours from submission</label><div><input id={`sla-${rule.priority}`} aria-label={`${rule.priority} target hours`} type="number" value={hours} min={1} max={720} step={1} required disabled={busy} onChange={event => setHours(event.target.value)} /><button className="btn btn-secondary btn-small" disabled={busy || Number(hours) === rule.hours}>{busy ? 'Saving…' : 'Save rule'}</button></div><small>Saved target: {rule.hours} hours</small>{error && <p className="work-error" role="alert">{error} <button className="text-link" type="button" onClick={refresh}>Reload saved rules</button></p>}
  </form>;
}
export default function AdminSla() {
  const config = useResource<AdminConfig>('/admin/config'); const data = useResource<Analytics>('/analytics/overview', { pollMs: 15000 });
  const [revision, setRevision] = useState(0);
  function refresh() { config.refresh(); data.refresh(); setRevision(value => value + 1); }
  return <><div className="page-title"><div><span className="eyebrow muted">ACCOUNTABILITY OVER TIME</span><h1>SLA monitoring</h1><p>Review open deadlines and configure the target for each priority.</p></div><button className="btn btn-secondary btn-small" onClick={refresh}><RefreshCw size={15} />Refresh</button></div>
    {data.error && <ErrorPanel message={data.error} retry={data.refresh} />}
    {data.data && <div className="admin-metrics sla-metrics">{[['Open breaches', data.data.stats.breached, 'breached'], ['Due within 24 hours', data.data.stats.dueSoon, 'due_soon'], ['Open without deadline', data.data.stats.missingDeadline, 'missing']].map(([label, count, filter]) => <Link className="stat-card" key={label} to={`/admin/complaints?sla=${filter}&sort=sla`}><div><span>{label}</span></div><strong>{count}</strong><small>Open matching issues →</small></Link>)}</div>}
    <section className="panel admin-panel"><div className="panel-heading"><h2>Priority targets</h2><span className="data-label">HOURS</span></div><p className="admin-scope">Changes apply to future analysis and explicit priority updates. Existing complaint deadlines stay as saved. Deadlines always start at the original citizen submission time.</p>
      {config.loading ? <Spinner /> : config.error ? <ErrorPanel message={config.error} retry={refresh} /> : config.data && <div className="sla-editors">{config.data.slaRules.map(rule => <RuleEditor key={`${rule.priority}:${rule.version}:${revision}`} initial={rule} refresh={refresh} />)}</div>}
    </section><div className="work-review-note"><p>Use an issue’s administrator controls to mark an escalation and record the reason. The background monitor checks open deadlines every 3 seconds and queues in-app escalation alerts once per saved deadline. Counts update every 15 seconds.</p></div>
  </>;
}
