import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Building2, CheckCircle2, ClipboardList, Clock3, HardHat, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner } from '../components/ui';
import { StatusBadge } from '../components/Complaints';
import { SlaCountdown } from '../components/Work';
import { statusLabel, type ComplaintList } from '../types/complaints';
import { RecentNotifications } from '../components/RecentNotifications';
import { OfficerIntake } from '../components/OfficerIntake';

interface StaffSummary {
  officer: { designation: string; isDepartmentHead?: boolean; departmentId: { name: string } };
  isDepartmentHead?: boolean;
  stats: { assigned: number; inProgress: number; solved: number; escalatedDept: number; slaBreached: number };
}

export default function OfficerDashboard() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const summary = useResource<StaffSummary>('/staff/summary', { pollMs: 3000 });
  const tasks = useResource<ComplaintList>(`/staff/tasks?${params.toString()}`, { pollMs: 3000 });

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  }
  function filter(event: FormEvent) { event.preventDefault(); update('search', search.trim()); }
  function refresh() { summary.refresh(); tasks.refresh(); }

  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow muted">DEPARTMENT OPERATIONS</span>
          <h1>Welcome, {user!.name.split(' ')[0]}.</h1>
          <p>Work issues forwarded to your department, upload evidence, and mark resolutions.</p>
        </div>
        <button className="btn btn-secondary btn-small" onClick={refresh} disabled={summary.loading || tasks.loading}>
          <RefreshCw size={15} />Refresh
        </button>
      </div>

      {summary.loading ? <Spinner label="Loading department workspace…" /> : summary.error ? <ErrorPanel message={summary.error} retry={summary.refresh} /> : summary.data && (
        <>
          <div className="officer-department">
            <span className="feature-icon"><HardHat size={23} /></span>
            <div>
              <strong>{summary.data.officer.departmentId?.name || 'Department'}</strong>
              <p>{summary.data.officer.designation} {summary.data.isDepartmentHead ? '· Department Head' : ''}</p>
            </div>
            <span className="data-label"><span />LIVE</span>
          </div>

          <div className="stats-grid">
            {[
              { label: 'Accepted', value: summary.data.stats.assigned, icon: ClipboardList, color: 'purple', note: 'Forwarded or accepted' },
              { label: 'In progress', value: summary.data.stats.inProgress, icon: HardHat, color: 'blue', note: 'Work started' },
              { label: 'Solved / Closed', value: summary.data.stats.solved, icon: CheckCircle2, color: 'green', note: 'Completed issues' },
              { label: 'SLA breached', value: summary.data.stats.slaBreached, icon: Clock3, color: 'pink', note: 'Past SLA deadline' },
            ].map(({ label, value, icon: Icon, color, note }) => (
              <article className="stat-card" key={label}>
                <div><span>{label}</span><span className={`stat-icon ${color}`}><Icon size={18} /></span></div>
                <strong>{value}</strong>
                <small>{note}</small>
              </article>
            ))}
          </div>

          {summary.data.isDepartmentHead && summary.data.stats.escalatedDept > 0 && (
            <div className="work-review-note">
              <ShieldAlert size={19} />
              <p><strong>{summary.data.stats.escalatedDept} escalated issue(s)</strong> in your department require Department Head attention.</p>
            </div>
          )}
        </>
      )}

      <OfficerIntake />

      <section className="panel task-queue" id="my-assignments">
        <div className="panel-heading">
          <div><span className="eyebrow muted">DEPARTMENT QUEUE</span><h2>Assigned &amp; Escalated Issues</h2></div>
          <span className="task-total">{tasks.data?.total ?? '…'} issues</span>
        </div>

        <div className="tabs workflow-tabs">
          <button aria-pressed={(params.get('status') || 'ACTIVE') === 'ACTIVE'} onClick={() => update('status', 'ACTIVE')}>My Active</button>
          {summary.data?.isDepartmentHead && (
            <button aria-pressed={params.get('status') === 'ESCALATED_DEPT'} onClick={() => update('status', 'ESCALATED_DEPT')}>Dept Escalated</button>
          )}
          <button aria-pressed={params.get('status') === 'SOLVED'} onClick={() => update('status', 'SOLVED')}>Solved</button>
        </div>

        <form className="work-filters" onSubmit={filter}>
          <div className="search-input"><Search size={16} /><input aria-label="Search tasks" placeholder="ID, title, or block" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <button className="btn btn-secondary btn-small" type="submit">Search</button>
          <select aria-label="Task status" value={params.get('status') || 'ACTIVE'} onChange={e => update('status', e.target.value)}>
            {['ACTIVE', 'ALL', 'FORWARDED', 'ACCEPTED', 'IN_PROGRESS', 'SOLVED', 'CLOSED', 'ESCALATED', 'REOPENED'].map(st => (
              <option key={st} value={st}>{st === 'ACTIVE' ? 'All open' : st === 'ALL' ? 'All' : statusLabel(st)}</option>
            ))}
          </select>
          <select aria-label="Priority" value={params.get('priority') || ''} onChange={e => update('priority', e.target.value)}>
            <option value="">All priorities</option>
            {['HIGH', 'MEDIUM', 'LOW'].map(level => <option key={level}>{level}</option>)}
          </select>
        </form>

        {tasks.loading ? <Spinner label="Loading issues…" /> : tasks.error ? <ErrorPanel message={tasks.error} retry={tasks.refresh} /> : tasks.data && (
          <>
            {tasks.data.complaints.length ? (
              <div className="task-cards">
                {tasks.data.complaints.map(task => (
                  <article className="task-card" key={task.id}>
                    <div className="task-card-heading"><span className="complaint-reference">#{task.complaintId}</span><StatusBadge status={task.status} /></div>
                    <h3><Link to={`/staff/complaints/${task.complaintId}`}>{task.title}</Link></h3>
                    <p className="complaint-place"><Building2 size={15} />{task.location.label}</p>
                    <div className="task-card-meta">
                      <span className={`urgency-pill ${(task.urgencyLevel || 'LOW').toLowerCase()}`}>{task.urgencyLevel || 'MEDIUM'}</span>
                      <SlaCountdown deadline={task.slaDeadline} resolved={['SOLVED', 'CLOSED'].includes(task.status)} />
                    </div>
                    <Link className="text-link" to={`/staff/complaints/${task.complaintId}`}>Open issue <ArrowRight size={15} /></Link>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-workspace"><HardHat size={32} /><h3>No issues in this view.</h3><p>Claim forwarded issues from the department inbox above.</p></div>
            )}
          </>
        )}
      </section>

      <RecentNotifications inboxPath="/staff/notifications" />
    </>
  );
}
