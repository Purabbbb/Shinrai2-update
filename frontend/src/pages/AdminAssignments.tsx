import { useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Building2, ClipboardList, HardHat, Loader2, RefreshCw, Search } from 'lucide-react';
import { api } from '../services/api';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import { StatusBadge } from '../components/Complaints';
import { SlaCountdown } from '../components/Work';
import type { Complaint, ComplaintList } from '../types/complaints';

export interface AvailableOfficer { id: string; name: string; departmentId: string; departmentName: string; activeTasks: number }
interface AssignmentList extends ComplaintList { officers: AvailableOfficer[] }

export function AssignmentCard({ complaint, officers, refresh }: { complaint: Complaint; officers: AvailableOfficer[]; refresh: () => void }) {
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef({ key: '', id: '' });
  const toast = useToast();
  const eligible = officers.filter(officer => officer.departmentId === complaint.departmentId && officer.id !== complaint.officerId);

  async function assign(event: FormEvent) {
    event.preventDefault();
    if (!selected || busy) return;
    const key = `${complaint.id}:${complaint.workVersion}:${selected}`;
    if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
    setBusy(true);
    setError('');
    try {
      await api(`/complaints/${complaint.complaintId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ requestId: request.current.id, expectedVersion: complaint.workVersion, officerId: selected }),
      });
      toast(`Assigned #${complaint.complaintId}.`);
      refresh();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="assignment-card">
      <div className="task-card-heading"><span className="complaint-reference">#{complaint.complaintId}</span><StatusBadge status={complaint.status} /></div>
      <h3><Link to={`/admin/assignments/${complaint.complaintId}`}>{complaint.title}</Link></h3>
      <p className="complaint-place"><Building2 size={14} />{complaint.location.label}</p>
      <div className="task-card-meta">
        <span className={`urgency-pill ${(complaint.urgencyLevel || 'LOW').toLowerCase()}`}>{complaint.urgencyLevel || 'MEDIUM'}</span>
        <SlaCountdown deadline={complaint.slaDeadline} resolved={['SOLVED', 'CLOSED', 'REJECTED'].includes(complaint.status)} />
      </div>
      <div className="assignment-department"><span>{complaint.departmentName || 'Unassigned'}</span>{complaint.officerName && <small>Assigned to {complaint.officerName}</small>}</div>
      <form className="assignment-form" onSubmit={e => void assign(e)}>
        <select value={selected} onChange={e => setSelected(e.target.value)} disabled={busy || !eligible.length} required>
          <option value="">{eligible.length ? 'Select department staff' : 'No eligible staff'}</option>
          {eligible.map(officer => <option key={officer.id} value={officer.id}>{officer.name} · {officer.activeTasks} open</option>)}
        </select>
        <button className="btn btn-primary btn-small" disabled={busy || !selected}>
          {busy ? <Loader2 size={16} className="spin" /> : <HardHat size={16} />}{complaint.officerId ? 'Reassign' : 'Assign'}
        </button>
      </form>
      {error && <div className="work-error" role="alert"><p>{error}</p></div>}
      <Link className="text-link" to={`/admin/assignments/${complaint.complaintId}`}>Open issue <ArrowRight size={14} /></Link>
    </article>
  );
}

export default function AdminAssignments() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const resource = useResource<AssignmentList>(`/admin/assignments?${params.toString()}`, { pollMs: 3000 });
  function update(key: string, value: string) { const next = new URLSearchParams(params); value ? next.set(key, value) : next.delete(key); if (key !== 'page') next.delete('page'); setParams(next); }

  return (
    <>
      <div className="page-title">
        <div><span className="eyebrow muted">ROUTING &amp; ESCALATION DESK</span><h1>Assign &amp; Resolve Escalations</h1><p>Assign forwarded or escalated issues to department staff.</p></div>
        <button className="btn btn-secondary btn-small" disabled={resource.loading} onClick={resource.refresh}><RefreshCw size={15} />Refresh</button>
      </div>
      <section className="panel task-queue">
        <div className="tabs assignment-tabs">
          <button className={(params.get('view') || 'waiting') === 'waiting' ? 'active' : ''} onClick={() => update('view', 'waiting')}>Awaiting Assignment</button>
          <button className={params.get('view') === 'escalated' ? 'active' : ''} onClick={() => update('view', 'escalated')}>Escalated</button>
          <button className={params.get('view') === 'assigned' ? 'active' : ''} onClick={() => update('view', 'assigned')}>Assigned</button>
        </div>
        <form className="work-filters" onSubmit={e => { e.preventDefault(); update('search', search.trim()); }}>
          <div className="search-input"><Search size={16} /><input aria-label="Search" placeholder="ID, title, or block" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <button className="btn btn-secondary btn-small" type="submit">Search</button>
        </form>
        {resource.loading ? <Spinner label="Loading…" /> : resource.error ? <ErrorPanel message={resource.error} retry={resource.refresh} /> : resource.data && (
          resource.data.complaints.length
            ? <div className="task-cards">{resource.data.complaints.map(c => <AssignmentCard key={c.id} complaint={c} officers={resource.data!.officers} refresh={resource.refresh} />)}</div>
            : <div className="empty-workspace"><ClipboardList size={32} /><h3>No issues in this queue.</h3></div>
        )}
      </section>
    </>
  );
}
