import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, Loader2, RefreshCw, Search } from 'lucide-react';
import { api } from '../services/api';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner, useToast } from './ui';
import { StatusBadge } from './Complaints';
import { formatDate, type Complaint } from '../types/complaints';

interface IntakeData {
  complaints: Complaint[];
  total: number;
  page: number;
  pages: number;
  isDepartmentHead?: boolean;
}

export function OfficerIntake() {
  const [scope, setScope] = useState<'department' | 'escalated'>('department');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [claiming, setClaiming] = useState('');
  const toast = useToast();

  const data = useResource<IntakeData>(`/staff/intake?scope=${scope}&page=${page}&search=${encodeURIComponent(filter)}`, { pollMs: 3000 });

  async function claim(issue: Complaint) {
    if (claiming) return;
    setClaiming(issue.complaintId);
    try {
      await api(`/staff/intake/${encodeURIComponent(issue.complaintId)}/claim`, {
        method: 'POST',
        body: JSON.stringify({ requestId: crypto.randomUUID(), expectedVersion: issue.workVersion }),
      });
      toast('Issue claimed and accepted into your queue.');
      await data.refresh();
    } catch (error) {
      toast((error as Error).message);
      await data.refresh();
    } finally {
      setClaiming('');
    }
  }

  return (
    <section className="panel officer-intake" id="department-inbox" aria-label="Department inbox">
      <div className="panel-heading">
        <div><span className="eyebrow muted">DEPARTMENT INBOX</span><h2>Forwarded &amp; Escalated Issues</h2></div>
        <button className="icon-btn" aria-label="Refresh inbox" onClick={data.refresh}><RefreshCw size={16} /></button>
      </div>

      <div className="tabs workflow-tabs">
        <button aria-pressed={scope === 'department'} onClick={() => { setScope('department'); setPage(1); }}>Unassigned in Department</button>
        {data.data?.isDepartmentHead && (
          <button aria-pressed={scope === 'escalated'} onClick={() => { setScope('escalated'); setPage(1); }}>Department Escalations</button>
        )}
      </div>

      <form className="work-filters" onSubmit={e => { e.preventDefault(); setFilter(search.trim()); setPage(1); }}>
        <div className="search-input"><Search size={16} /><input aria-label="Search inbox" placeholder="Issue ID, title, or block" value={search} onChange={e => setSearch(e.target.value)} maxLength={100} /></div>
        <button className="btn btn-secondary btn-small">Find</button>
      </form>

      {data.error && <ErrorPanel message={data.error} retry={data.refresh} />}
      {data.loading ? <Spinner label="Loading department inbox…" /> : data.data && (
        <>
          {data.data.complaints.length ? (
            <div className="intake-cards">
              {data.data.complaints.map(issue => (
                <article className="intake-card" key={issue.complaintId}>
                  <div className="task-card-heading"><span className="complaint-reference">#{issue.complaintId}</span><StatusBadge status={issue.status} /></div>
                  <h3>{issue.title}</h3>
                  <p className="complaint-place"><Building2 size={14} />{issue.location.label}</p>
                  <p>{issue.category} · {issue.urgencyLevel || 'MEDIUM'}</p>
                  <time dateTime={issue.createdAt}>{formatDate(issue.createdAt, true)}</time>
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                    {!issue.officerId && (
                      <button className="btn btn-primary btn-small" disabled={!!claiming} onClick={() => void claim(issue)}>
                        {claiming === issue.complaintId ? <Loader2 className="spin" size={15} /> : <CheckCircle2 size={15} />} Claim &amp; Accept
                      </button>
                    )}
                    <Link className="text-link" to={`/staff/complaints/${issue.complaintId}`}>Open</Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="empty-search">No unassigned or escalated issues in your department inbox.</p>
          )}
        </>
      )}
    </section>
  );
}
