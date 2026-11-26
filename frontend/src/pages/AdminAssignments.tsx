import { useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList, HardHat, Loader2, MapPin, RefreshCw, Search } from 'lucide-react';
import { api } from '../services/api';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import { StatusBadge } from '../components/Complaints';
import { SlaCountdown } from '../components/Work';
import type { Complaint, ComplaintList } from '../types/complaints';

export interface AvailableOfficer { id: string; name: string; departmentId: string; departmentName: string; activeTasks: number }
interface AssignmentList extends ComplaintList { officers: AvailableOfficer[] }
export function AssignmentCard({ complaint, officers, refresh }: { complaint: Complaint; officers: AvailableOfficer[]; refresh: () => void }) {
  const [selected, setSelected] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const request = useRef({ key: '', id: '' }); const toast = useToast();
  const canAssign = complaint.analysisState === 'COMPLETE' && ['AI_ANALYZED', 'ASSIGNED'].includes(complaint.status);
  const eligible = officers.filter(officer => officer.departmentId === complaint.departmentId && officer.id !== complaint.officerId);
  async function assign(event: FormEvent) {
    event.preventDefault(); if (!selected || busy) return;
    const key = `${complaint.id}:${complaint.workVersion}:${selected}`;
    if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
    setBusy(true); setError('');
    try {
      await api(`/complaints/${complaint.complaintId}/assign`, { method: 'POST', body: JSON.stringify({ requestId: request.current.id, expectedVersion: complaint.workVersion, officerId: selected }) });
      toast(`Assignment saved for #${complaint.complaintId}.`); refresh();
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return <article className="assignment-card"><div className="task-card-heading"><span className="complaint-reference">#{complaint.complaintId}</span><StatusBadge status={complaint.status} /></div><h3><Link to={`/admin/assignments/${complaint.complaintId}`}>{complaint.title}</Link></h3><p className="complaint-place"><MapPin size={14} />{complaint.location.label}</p><div className="task-card-meta"><span className={`urgency-pill ${(complaint.urgencyLevel || 'LOW').toLowerCase()}`}>{complaint.urgencyLevel || 'Unrated'}</span><SlaCountdown deadline={complaint.slaDeadline} resolved={complaint.status === 'RESOLVED'} /></div><div className="assignment-department"><span>{complaint.departmentName || 'Department routing needs review'}</span>{complaint.officerName && <small>Assigned to {complaint.officerName}</small>}</div>
    {canAssign && <form className="assignment-form" onSubmit={event => void assign(event)}><label htmlFor={`officer-${complaint.id}`}>Responsible officer</label><select id={`officer-${complaint.id}`} value={selected} onChange={event => setSelected(event.target.value)} disabled={busy || !eligible.length} required><option value="">{eligible.length ? 'Select an officer' : 'No eligible officer available'}</option>{eligible.map(officer => <option key={officer.id} value={officer.id}>{officer.name} · {officer.activeTasks} open tasks</option>)}</select><button className="btn btn-primary btn-small" disabled={busy || !selected}>{busy ? <Loader2 size={16} className="spin" /> : <HardHat size={16} />}{complaint.officerId ? 'Reassign officer' : 'Assign officer'}</button></form>}
    {!canAssign && complaint.status === 'SUBMITTED' && <p className="work-help">{complaint.analysisState === 'FAILED' ? 'Analysis needs attention. Open the complaint to retry routing.' : 'Report received. Analysis and department routing are in progress.'}</p>}
    {canAssign && !eligible.length && <p className="work-help">{complaint.officerId ? 'No other active officer is configured in this department.' : 'An active officer in the routed department is required. This task remains unassigned.'} <Link to={`/admin/directory?department=${complaint.departmentId || ''}#add-officer`}>Add an officer for this department</Link></p>}
    {error && <div className="work-error" role="alert"><p>{error}</p><button className="text-link" onClick={refresh}>Refresh assignments</button></div>}
    <Link className="text-link" to={`/admin/assignments/${complaint.complaintId}`}>Review complaint <ArrowRight size={14} /></Link>
  </article>;
}

export default function AdminAssignments() {
  const [params, setParams] = useSearchParams(); const [search, setSearch] = useState(params.get('search') || '');
  const resource = useResource<AssignmentList>(`/admin/assignments?${params.toString()}`, { pollMs: 3000 });
  function update(key: string, value: string) { const next = new URLSearchParams(params); value ? next.set(key, value) : next.delete(key); if (key !== 'page') next.delete('page'); setParams(next); }
  return <>
    <div className="page-title"><div><span className="eyebrow muted">RESPONSIBILITY STARTS HERE</span><h1>Assign the next step.</h1><p>Connect an analyzed complaint with an officer in its department.</p></div><button className="btn btn-secondary btn-small" disabled={resource.loading} onClick={resource.refresh}><RefreshCw size={15} />Refresh</button></div>
    <div className="work-review-note"><HardHat size={20} /><p>Assignments stay editable until the officer accepts. Open-task counts help you distribute work. Review submitted evidence from the verification queue.</p></div>
    <section className="panel task-queue"><div className="panel-heading"><h2>Assignment desk</h2><span className="task-total">{resource.data?.total ?? '…'} {resource.data?.total === 1 ? 'complaint' : 'complaints'}</span></div>
      <div className="tabs assignment-tabs"><button className={(params.get('view') || 'waiting') === 'waiting' ? 'active' : ''} aria-pressed={(params.get('view') || 'waiting') === 'waiting'} onClick={() => update('view', 'waiting')}>Awaiting assignment</button><button className={params.get('view') === 'assigned' ? 'active' : ''} aria-pressed={params.get('view') === 'assigned'} onClick={() => update('view', 'assigned')}>Assigned / In progress</button></div>
      <form className="work-filters" onSubmit={event => { event.preventDefault(); update('search', search.trim()); }}><div className="search-input"><Search size={16} /><input aria-label="Search assignments" placeholder="ID, issue, or location" value={search} onChange={event => setSearch(event.target.value)} /></div><button className="btn btn-secondary btn-small" type="submit">Search</button><select aria-label="Assignment priority" value={params.get('priority') || ''} onChange={event => update('priority', event.target.value)}><option value="">All priorities</option>{['HIGH', 'MEDIUM', 'LOW'].map(level => <option key={level}>{level}</option>)}</select></form>
      {resource.loading ? <Spinner label="Loading assignment desk…" /> : resource.error ? <ErrorPanel message={resource.error} retry={resource.refresh} /> : resource.data && <>
        {resource.data.complaints.length ? <div className="task-cards">{resource.data.complaints.map(complaint => <AssignmentCard key={complaint.id} complaint={complaint} officers={resource.data!.officers} refresh={resource.refresh} />)}</div> : <div className="empty-workspace"><ClipboardList size={32} /><h3>No complaints awaiting this step.</h3><p>Analyzed independent complaints appear here. Clear your filters or refresh after a new report finishes analysis.</p></div>}
        {resource.data.pages > 1 && <div className="work-pagination"><button className="btn btn-secondary btn-small" disabled={resource.data.page <= 1} onClick={() => update('page', String(resource.data!.page - 1))}>Previous</button><span>Page {resource.data.page} of {resource.data.pages}</span><button className="btn btn-secondary btn-small" disabled={resource.data.page >= resource.data.pages} onClick={() => update('page', String(resource.data!.page + 1))}>Next</button></div>}
      </>}
    </section>
  </>;
}
