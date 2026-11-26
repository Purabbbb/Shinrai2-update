import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, MapPin, RefreshCw, Search } from 'lucide-react';
import { api } from '../services/api';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner, useToast } from './ui';
import { StatusBadge } from './Complaints';
import { formatDate, type ComplaintStatus } from '../types/complaints';

interface IntakeReport { complaintId: string; title: string; status: ComplaintStatus; category: string; location: { label: string }; author: { name: string }; assignment: { name: string } | null; createdAt: string; workVersion: number; canClaim: boolean; canWork: boolean }
interface IntakeData { reports: IntakeReport[]; total: number; page: number; pages: number }
export function OfficerIntake() {
  const [scope, setScope] = useState('department'); const [search, setSearch] = useState(''); const [filter, setFilter] = useState(''); const [page, setPage] = useState(1);
  const [claiming, setClaiming] = useState(''); const toast = useToast();
  const data = useResource<IntakeData>(`/officer/intake?scope=${scope}&page=${page}&search=${encodeURIComponent(filter)}`, { pollMs: 3000 });
  async function claim(report: IntakeReport) {
    if (claiming) return;
    setClaiming(report.complaintId);
    try { await api(`/officer/intake/${encodeURIComponent(report.complaintId)}/claim`, { method: 'POST', body: JSON.stringify({ requestId: crypto.randomUUID(), expectedVersion: report.workVersion }) }); toast('Case claimed. It is now in My assignments.'); await data.refresh(); }
    catch (error) { toast((error as Error).message); await data.refresh(); }
    finally { setClaiming(''); }
  }
  return <section className="panel officer-intake" id="department-inbox" aria-label="Department and public reports">
    <div className="panel-heading"><div><span className="eyebrow muted">LIVE REPORT INTAKE</span><h2>Department & public reports</h2></div><button className="icon-btn" aria-label="Refresh report intake" onClick={data.refresh}><RefreshCw size={16} /></button></div>
    <div className="tabs workflow-tabs"><button aria-pressed={scope === 'department'} onClick={() => { setScope('department'); setPage(1); }}>My department · unassigned</button><button aria-pressed={scope === 'city'} onClick={() => { setScope('city'); setPage(1); }}>All public reports</button></div>
    <p className="work-help">{scope === 'department' ? 'Reports routed to your department appear here before assignment. An admin assigns responsibility; assigned work appears in My assignments below.' : 'Find any publicly reported issue here. Reports in other departments remain visible, while private work and resolution actions require your assignment.'} Updates refresh every 3 seconds.</p>
    <form className="work-filters" onSubmit={event => { event.preventDefault(); setFilter(search.trim()); setPage(1); }}><div className="search-input"><Search size={16} /><input aria-label="Search report intake" placeholder="Complaint ID, title or location" value={search} onChange={event => setSearch(event.target.value)} maxLength={100} /></div><button className="btn btn-secondary btn-small">Find report</button></form>
    {data.error && <ErrorPanel message={data.error} retry={data.refresh} />}
    {data.loading ? <Spinner label="Loading saved reports…" /> : data.data && <>
      {data.data.reports.length ? <div className="intake-cards">{data.data.reports.map(report => <article className="intake-card" key={report.complaintId}>
        <div className="task-card-heading"><span className="complaint-reference">#{report.complaintId}</span><StatusBadge status={report.status} /></div>
        <h3>{report.title}</h3><p className="complaint-place"><MapPin size={14} />{report.location.label}</p>
        <p>{report.category} · Reported by {report.author.name}</p><time dateTime={report.createdAt}>{formatDate(report.createdAt, true)}</time>
        <p className="intake-responsibility">{report.assignment ? `Assigned to ${report.assignment.name}` : 'Awaiting admin assignment'}</p>
        {scope === 'department' && report.canClaim && <button className="btn btn-primary btn-small" disabled={!!claiming} onClick={() => void claim(report)}>{claiming === report.complaintId ? <Loader2 className="spin" size={15} /> : <CheckCircle2 size={15} />}Take case</button>}
        <Link className="text-link" to={report.canWork ? `/officer/complaints/${report.complaintId}` : `/community/reports/${report.complaintId}`}>{report.canWork ? 'Open my task' : 'View public report'}</Link>
      </article>)}</div> : <p className="empty-search">{scope === 'department' ? 'No unassigned reports match in your department. Use All public reports to find an issue from another department.' : 'No public reports match your search.'}</p>}
      {data.data.pages > 1 && <div className="work-pagination"><button className="btn btn-secondary btn-small" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous intake page</button><span>Page {page} of {data.data.pages}</span><button className="btn btn-secondary btn-small" disabled={page >= data.data.pages} onClick={() => setPage(value => value + 1)}>Next intake page</button></div>}
    </>}
  </section>;
}
