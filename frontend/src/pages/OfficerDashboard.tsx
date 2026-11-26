import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ClipboardList, Clock3, HardHat, MapPin, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner } from '../components/ui';
import { StatusBadge } from '../components/Complaints';
import { SlaCountdown } from '../components/Work';
import { statusLabel, type ComplaintList } from '../types/complaints';
import { RecentNotifications } from '../components/RecentNotifications';
import { OfficerIntake } from '../components/OfficerIntake';

interface OfficerSummary { officer: { designation: string; departmentId: { name: string } }; stats: { assigned: number; inProgress: number; completed: number; slaBreached: number; awaitingVerification: number } }
export default function OfficerDashboard() {
  const { user } = useAuth(); const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const summary = useResource<OfficerSummary>('/officer/summary', { pollMs: 3000 });
  const tasks = useResource<ComplaintList>(`/officer/tasks?${params.toString()}`, { pollMs: 3000 });
  function update(key: string, value: string) { const next = new URLSearchParams(params); value ? next.set(key, value) : next.delete(key); if (key !== 'page') next.delete('page'); setParams(next); }
  function filter(event: FormEvent) { event.preventDefault(); update('search', search.trim()); }
  function refresh() { summary.refresh(); tasks.refresh(); }
  return <>
    <div className="page-title"><div><span className="eyebrow muted">FIELD OPERATIONS</span><h1>Welcome, {user!.name.split(' ')[0]}.</h1><p>Every assignment is a chance to put something right.</p></div><button className="btn btn-secondary btn-small" onClick={refresh} disabled={summary.loading || tasks.loading}><RefreshCw size={15} />Refresh</button></div>
    <div className="release-links staff-actions"><a href="#department-inbox">Department & public reports</a><a href="#my-assignments">My assignments</a><Link to="/citizen/dashboard">My Citizen workspace</Link></div>
    {summary.loading ? <Spinner label="Loading your field workspace…" /> : summary.error ? <ErrorPanel message={summary.error} retry={summary.refresh} /> : summary.data && <>
      <div className="officer-department"><span className="feature-icon"><HardHat size={23} /></span><div><strong>{summary.data.officer.departmentId?.name || 'Department unavailable'}</strong><p>{summary.data.officer.designation} · Your assigned tasks and work records</p></div><span className="data-label"><span />LIVE DATABASE</span></div>
      <div className="stats-grid">{[
        { label: 'Assigned', value: summary.data.stats.assigned, icon: ClipboardList, color: 'purple', note: 'New or accepted assignments' },
        { label: 'In progress', value: summary.data.stats.inProgress, icon: HardHat, color: 'blue', note: 'Work has started' },
        { label: 'Completed', value: summary.data.stats.completed, icon: CheckCircle2, color: 'green', note: 'Resolved and verified completions' },
        { label: 'SLA breached', value: summary.data.stats.slaBreached, icon: Clock3, color: 'pink', note: 'Open tasks past their deadline' },
      ].map(({ label, value, icon: Icon, color, note }) => <article className="stat-card" key={label}><div><span>{label}</span><span className={`stat-icon ${color}`}><Icon size={18} /></span></div><strong>{value}</strong><small>{note}</small></article>)}</div>
      <div className="work-review-note"><ShieldCheck size={19} /><p><strong>{summary.data.stats.awaitingVerification} awaiting verification.</strong> Resolve a solved issue directly, or submit evidence for administrator verification.</p></div>
    </>}
    <OfficerIntake />
    <section className="panel task-queue" id="my-assignments"><div className="panel-heading"><div><span className="eyebrow muted">A CLEAR NEXT STEP</span><h2>My assignments</h2></div><span className="task-total">{tasks.data?.total ?? '…'} {tasks.data?.total === 1 ? 'task' : 'tasks'}</span></div>
      <div className="tabs workflow-tabs"><button aria-pressed={(params.get('status') || 'ACTIVE') === 'ACTIVE'} onClick={() => update('status', 'ACTIVE')}>My assigned issues</button><button aria-pressed={params.get('status') === 'RESOLVED'} onClick={() => update('status', 'RESOLVED')}>Resolved / Closed</button></div>
      <form className="work-filters" onSubmit={filter}><div className="search-input"><Search size={16} /><input aria-label="Search tasks" placeholder="ID, issue, or location" value={search} onChange={event => setSearch(event.target.value)} /></div><button className="btn btn-secondary btn-small" type="submit">Search</button>
        <select aria-label="Task status" value={params.get('status') || 'ACTIVE'} onChange={event => update('status', event.target.value)}>{['ACTIVE', 'ALL', 'ASSIGNED', 'OFFICER_ACCEPTED', 'IN_PROGRESS', 'VERIFICATION_PENDING', 'RESOLVED'].map(status => <option key={status} value={status}>{status === 'ACTIVE' ? 'All open tasks' : status === 'ALL' ? 'All tasks' : statusLabel(status)}</option>)}</select>
        <select aria-label="Task priority" value={params.get('priority') || ''} onChange={event => update('priority', event.target.value)}><option value="">All priorities</option>{['HIGH', 'MEDIUM', 'LOW'].map(level => <option key={level}>{level}</option>)}</select>
        <select aria-label="Sort tasks" value={params.get('sort') || 'priority'} onChange={event => update('sort', event.target.value)}><option value="priority">Highest priority</option><option value="deadline">Soonest deadline</option><option value="newest">Newest assignment</option></select>
      </form>
      {tasks.loading ? <Spinner label="Loading assignments…" /> : tasks.error ? <ErrorPanel message={tasks.error} retry={tasks.refresh} /> : tasks.data && <>
        {tasks.data.complaints.length ? <div className="task-cards">{tasks.data.complaints.map(task => <article className="task-card" key={task.id}><div className="task-card-heading"><span className="complaint-reference">#{task.complaintId}</span><StatusBadge status={task.status} /></div><h3><Link to={`/officer/complaints/${task.complaintId}`}>{task.title}</Link></h3><p className="complaint-place"><MapPin size={15} />{task.location.label}</p><div className="task-card-meta"><span className={`urgency-pill ${(task.urgencyLevel || 'LOW').toLowerCase()}`}>{task.urgencyLevel || 'Unrated'}</span><SlaCountdown deadline={task.slaDeadline} resolved={task.status === 'RESOLVED'} /></div><Link className="text-link" to={`/officer/complaints/${task.complaintId}`}>Open task <ArrowRight size={15} /></Link></article>)}</div>
          : <div className="empty-workspace"><HardHat size={32} /><h3>No assignments to show.</h3><p>New tasks appear when an administrator assigns them to you. The queue updates automatically while this page is visible.</p></div>}
        {tasks.data.pages > 1 && <div className="work-pagination"><button className="btn btn-secondary btn-small" disabled={tasks.data.page <= 1} onClick={() => update('page', String(tasks.data!.page - 1))}>Previous</button><span>Page {tasks.data.page} of {tasks.data.pages}</span><button className="btn btn-secondary btn-small" disabled={tasks.data.page >= tasks.data.pages} onClick={() => update('page', String(tasks.data!.page + 1))}>Next</button></div>}
      </>}
    </section>
    <RecentNotifications inboxPath="/officer/notifications" />
  </>;
}
