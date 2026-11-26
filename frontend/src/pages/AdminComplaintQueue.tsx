import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, ClipboardList, Download, RefreshCw } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import { StatusBadge } from '../components/Complaints';
import { SlaCountdown } from '../components/Work';
import { STATUSES, formatDate, statusLabel, type Complaint, type ComplaintList } from '../types/complaints';
import type { AdminConfig } from '../types/admin';

export default function AdminComplaintQueue({ verification = false }: { verification?: boolean }) {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const toast = useToast();
  useEffect(() => { setSearch(params.get('search') || ''); }, [params]);

  const query = new URLSearchParams(params);
  const resource = useResource<ComplaintList>(`/admin/complaints?${query}`, { pollMs: 3000 });
  const faqResource = useResource<{ suggestions: Complaint[] }>('/knowledge/faq-suggestions', { pollMs: verification ? 5000 : undefined });
  const config = useResource<AdminConfig>('/admin/config');

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  }

  function select(key: string, label: string, options: [string, string][]) {
    return (
      <label>{label}
        <select aria-label={label} value={params.get(key) || ''} onChange={e => update(key, e.target.value)}>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>
    );
  }

  async function publishFaq(c: Complaint) {
    await api(`/knowledge/faq-suggestions/${c.complaintId}/publish`, {
      method: 'POST',
      body: JSON.stringify({
        title: c.title,
        body: `Issue: ${c.title}\n\nResolution: ${c.resolutionNotes || c.resolution?.notes || 'Resolved by department staff.'}`,
        audience: 'BOTH',
        tags: [c.category || 'faq'],
      }),
    });
    toast(`Published #${c.complaintId} as a Knowledge Base FAQ!`);
    faqResource.refresh();
  }

  if (verification) {
    return (
      <>
        <div className="page-title">
          <div>
            <span className="eyebrow muted">KNOWLEDGE BASE GROWTH</span>
            <h1>FAQ Suggestions from Solved Issues</h1>
            <p>Review solved tickets flagged by staff and publish them as redacted Knowledge Base articles.</p>
          </div>
          <button className="btn btn-secondary btn-small" onClick={faqResource.refresh}><RefreshCw size={15} />Refresh</button>
        </div>
        {faqResource.loading ? <Spinner label="Loading FAQ suggestions…" /> : faqResource.error ? <ErrorPanel message={faqResource.error} retry={faqResource.refresh} /> : (
          <section className="panel admin-panel" style={{ display: 'grid', gap: '0.85rem' }}>
            {faqResource.data?.suggestions.length ? faqResource.data.suggestions.map(item => (
              <div key={item.id} style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <strong>#{item.complaintId} · {item.title}</strong>
                  <p className="muted" style={{ fontSize: '0.88rem' }}>{item.resolutionNotes || item.resolution?.notes}</p>
                </div>
                <button type="button" className="btn btn-primary btn-small" onClick={() => void publishFaq(item)}>
                  <BookOpen size={14} /> Publish as KB Article
                </button>
              </div>
            )) : <p className="muted">No pending FAQ suggestions right now.</p>}
          </section>
        )}
      </>
    );
  }

  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow muted">ADMINISTRATION QUEUE</span>
          <h1>All Campus Issues</h1>
          <p>Filter, inspect, escalate, or export campus issues.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <a className="btn btn-secondary btn-small" href="/api/admin/complaints/export" target="_blank" rel="noreferrer"><Download size={15} />Export CSV</a>
          <button className="btn btn-secondary btn-small" onClick={resource.refresh} disabled={resource.fetching}><RefreshCw size={15} />Refresh</button>
        </div>
      </div>

      <section className="panel admin-panel admin-queue">
        <div className="admin-queue-heading"><h2>{resource.data?.total ?? '…'} matching issues</h2></div>
        <form className="admin-search" onSubmit={e => { e.preventDefault(); update('search', search.trim()); }}>
          <input aria-label="Search issues" placeholder="Search by ID, title, or block" value={search} onChange={e => setSearch(e.target.value)} maxLength={100} />
          <button className="btn btn-secondary btn-small">Search</button>
          <button className="text-link" type="button" onClick={() => setParams({})}>Clear filters</button>
        </form>

        <div className="admin-filters">
          {select('priority', 'Priority', [['', 'All priorities'], ...['HIGH', 'MEDIUM', 'LOW'].map(v => [v, statusLabel(v)] as [string, string])])}
          {select('status', 'Status', [['', 'All statuses'], ['OPEN', 'All open'], ...STATUSES.map(v => [v, statusLabel(v)] as [string, string])])}
          {select('department', 'Department', [['', 'All departments'], ['unassigned', 'Unassigned'], ...(config.data?.departments.map(item => [item._id, item.name] as [string, string]) || [])])}
          {select('sla', 'SLA', [['', 'All deadlines'], ['breached', 'Open breaches'], ['due_soon', 'Due within 24h']])}
          {select('sort', 'Sort by', [['', 'Newest first'], ['oldest', 'Oldest first'], ['priority', 'Highest priority'], ['sla', 'SLA breached first']])}
          {select('escalated', 'Escalation', [['', 'All issues'], ['true', 'Escalated only'], ['false', 'Not escalated']])}
        </div>

        {resource.error && <ErrorPanel message={resource.error} retry={resource.refresh} />}
        {resource.loading ? <Spinner label="Loading issues…" /> : resource.data && (
          <>
            {resource.data.complaints.length ? (
              <div className="table-scroll admin-table" tabIndex={0}>
                <table>
                  <thead><tr>{['ID / Issue', 'Type', 'Priority', 'Location', 'Department / Staff', 'Status', 'SLA', 'Created', 'Action'].map(l => <th key={l}>{l}</th>)}</tr></thead>
                  <tbody>
                    {resource.data.complaints.map(item => (
                      <tr key={item.id}>
                        <td><Link to={`/admin/complaints/${item.complaintId}`}><strong>#{item.complaintId}</strong><span>{item.title}</span></Link>{(item.escalationLevel || 0) > 0 && <small className="escalation-tag">L{item.escalationLevel} Escalated</small>}</td>
                        <td>{item.category || 'General'}</td>
                        <td><span className={`urgency-pill ${(item.urgencyLevel || '').toLowerCase()}`}>{item.urgencyLevel || 'MEDIUM'}</span></td>
                        <td>{item.location.label}</td>
                        <td>{item.departmentName || 'Unassigned'}<small>{item.officerName || 'Unassigned'}</small></td>
                        <td><StatusBadge status={item.status} /></td>
                        <td><SlaCountdown deadline={item.slaDeadline} resolved={['SOLVED', 'CLOSED', 'REJECTED'].includes(item.status)} /></td>
                        <td>{formatDate(item.createdAt)}</td>
                        <td><Link className="text-link" to={`/admin/complaints/${item.complaintId}`}>Open</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <div className="empty-workspace"><ClipboardList size={30} /><h3>No matching issues.</h3></div>}
          </>
        )}
      </section>
    </>
  );
}
