import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ClipboardList, RefreshCw } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner } from '../components/ui';
import { StatusBadge } from '../components/Complaints';
import { SlaCountdown } from '../components/Work';
import { CATEGORIES, STATUSES, formatDate, statusLabel, type ComplaintList } from '../types/complaints';
import type { AdminConfig } from '../types/admin';

export default function AdminComplaintQueue({ verification = false }: { verification?: boolean }) {
  const [params, setParams] = useSearchParams(); const [search, setSearch] = useState(params.get('search') || '');
  useEffect(() => { setSearch(params.get('search') || ''); }, [params]);
  const query = new URLSearchParams(params); if (verification) { query.set('status', 'VERIFICATION_PENDING'); query.set('scope', 'issues'); }
  const resource = useResource<ComplaintList>(`/admin/complaints?${query}`, { pollMs: 3000 });
  const config = useResource<AdminConfig>('/admin/config');
  function update(key: string, value: string) { const next = new URLSearchParams(params); value ? next.set(key, value) : next.delete(key); if (key !== 'page') next.delete('page'); setParams(next); }
  function select(key: string, label: string, options: [string, string][]) { return <label>{label}<select aria-label={label} value={params.get(key) || ''} onChange={event => update(key, event.target.value)}>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>; }
  return <>
    <div className="page-title"><div><span className="eyebrow muted">{verification ? 'EVIDENCE BEFORE CLOSURE' : 'ONE CONNECTED WORK QUEUE'}</span><h1>{verification ? 'Resolution verification' : 'Complaint queue'}</h1><p>{verification ? 'Inspect the submitted work, then verify or return it with a reason.' : 'Filter saved reports and move each independent issue toward a verified outcome.'}</p></div><button className="btn btn-secondary btn-small" onClick={resource.refresh} disabled={resource.fetching}><RefreshCw size={15} />Refresh</button></div>
    <section className="panel admin-panel admin-queue"><div className="admin-queue-heading"><h2>{resource.data?.total ?? '…'} matching {verification ? 'resolutions' : 'reports'}</h2><span>Updates every 15 seconds</span></div>
      <form className="admin-search" onSubmit={event => { event.preventDefault(); update('search', search.trim()); }}><input aria-label="Search complaints" placeholder="Search by ID, issue, or location" value={search} onChange={event => setSearch(event.target.value)} maxLength={100} /><button className="btn btn-secondary btn-small">Search</button><button className="text-link" type="button" onClick={() => setParams({})}>Clear filters</button></form>
      <div className="admin-filters">
        {select('category', 'Category', [['', 'All categories'], ...[...CATEGORIES, 'Uncategorized'].map(value => [value, value] as [string, string])])}
        {select('priority', 'Priority', [['', 'All priorities'], ...['HIGH', 'MEDIUM', 'LOW'].map(value => [value, statusLabel(value)] as [string, string])])}
        {!verification && select('status', 'Status', [['', 'All statuses'], ['OPEN', 'All open statuses'], ...STATUSES.map(value => [value, statusLabel(value)] as [string, string])])}
        {select('department', 'Department', [['', 'All departments'], ['unassigned', 'Unassigned'], ...(config.data?.departments.map(item => [item._id, item.name] as [string, string]) || [])])}
        {select('sla', 'SLA', [['', 'All deadlines'], ['breached', 'Open breaches'], ['due_soon', 'Due within 24 hours'], ['missing', 'Open without deadline']])}
        {select('sort', 'Sort by', [['', 'Newest first'], ['oldest', 'Oldest first'], ['priority', 'Highest priority'], ['sla', 'SLA breached first']])}
        {!verification && select('scope', 'Report scope', [['', 'Independent issues'], ['all', 'All reports'], ['linked', 'Linked reports only']])}
        {select('escalated', 'Escalation', [['', 'All issues'], ['true', 'Marked for escalation'], ['false', 'Not marked']])}
        <label>From (IST)<input aria-label="From date" type="date" value={params.get('from') || ''} max={params.get('to') || undefined} onChange={event => update('from', event.target.value)} /></label><label>To (IST)<input aria-label="To date" type="date" value={params.get('to') || ''} min={params.get('from') || undefined} onChange={event => update('to', event.target.value)} /></label>
      </div>
      {config.error && <p role="alert" className="work-error">Department choices unavailable: {config.error} <button className="text-link" onClick={config.refresh}>Retry configuration</button></p>}
      {resource.error && <ErrorPanel message={resource.error} retry={resource.refresh} />}
      {resource.loading ? <Spinner label="Loading complaints…" /> : resource.data && <>
        {resource.data.complaints.length ? <div className="table-scroll admin-table" tabIndex={0} role="region" aria-label="Complaint results, scroll horizontally for all columns"><table><thead><tr>{['ID / Issue', 'Category', 'Priority', 'Location', 'Department / Officer', 'Status', 'SLA', 'Created (IST)', 'Action'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{resource.data.complaints.map(item => <tr key={item.id}><td><Link to={`/admin/complaints/${item.complaintId}`}><strong>#{item.complaintId}</strong><span>{item.title}</span></Link>{item.isDemo && <small className="demo-badge">DEMO</small>}{item.parentComplaintId && <small>Linked report</small>}{item.escalation && <small className="escalation-tag">Escalated</small>}</td><td>{item.category || 'Uncategorized'}</td><td><span className={`urgency-pill ${(item.urgencyLevel || '').toLowerCase()}`}>{item.urgencyLevel || 'Unrated'}</span></td><td>{item.location.label}</td><td>{item.departmentName || 'Unassigned'}<small>{item.officerName || 'No officer assigned'}</small></td><td><StatusBadge status={item.status} /></td><td><SlaCountdown deadline={item.slaDeadline} resolved={item.status === 'RESOLVED'} /></td><td>{new Date(item.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })}</td><td><Link className="text-link" to={`/admin/complaints/${item.complaintId}`}>{verification ? 'Review' : 'Open'}</Link></td></tr>)}</tbody></table></div> : <div className="empty-workspace"><ClipboardList size={30} /><h3>{verification ? 'No resolutions awaiting review.' : 'No reports match these filters.'}</h3><p>{verification ? 'Officer submissions appear here when their before and after evidence is saved.' : 'Clear a filter or check again after a citizen submits an issue.'}</p></div>}
        {resource.data.pages > 1 && <div className="work-pagination"><button className="btn btn-secondary btn-small" disabled={resource.data.page <= 1} onClick={() => update('page', String(resource.data!.page - 1))}>Previous</button><span>Page {resource.data.page} of {resource.data.pages}</span><button className="btn btn-secondary btn-small" disabled={resource.data.page >= resource.data.pages} onClick={() => update('page', String(resource.data!.page + 1))}>Next</button></div>}
        {resource.updatedAt && <p className="work-help">Last received {formatDate(resource.updatedAt.toISOString(), true)}. Linked reports follow their parent issue’s status and deadline.</p>}
      </>}
    </section>
  </>;
}
