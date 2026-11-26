import { Link } from 'react-router-dom';
import { ArrowRight, BellDot, CheckCircle2, ClipboardList, Clock3, LockKeyhole, MapPin, Plus, RefreshCw } from 'lucide-react';
import { ComplaintCards, EmptyComplaints } from '../components/Complaints';
import { ErrorPanel, Spinner } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { formatDate, type CitizenSummary } from '../types/complaints';
import { RecentNotifications } from '../components/RecentNotifications';

export default function CitizenDashboard() {
  const { user } = useAuth();
  const { data, error, loading, refresh } = useResource<CitizenSummary>('/citizen/summary', { pollMs: 3000 });
  return <>
    <div className="page-title"><div><span className="eyebrow muted">YOUR NEIGHBOURHOOD. YOUR NEXT STEP.</span><h1>Welcome, {user!.name.split(' ')[0]}<span className="title-period">.</span></h1><p>Your concerns, collected in one place.</p></div><Link to="/citizen/report" className="btn btn-primary"><Plus size={17} />Report new issue</Link></div>
    <RecentNotifications inboxPath="/citizen/notifications" />
    {loading ? <Spinner label="Loading your complaints…" /> : error ? <ErrorPanel message={error} retry={refresh} /> : data && <>
      <div className="stats-grid citizen-stats">{[
        { label: 'My complaints', value: data.stats.total, icon: ClipboardList, color: 'purple', note: 'All reports you have submitted' },
        { label: 'Open complaints', value: data.stats.open, icon: Clock3, color: 'blue', note: 'Reports awaiting completion' },
        { label: 'Resolved complaints', value: data.stats.resolved, icon: CheckCircle2, color: 'green', note: 'Reports marked resolved' },
        { label: 'Pending actions', value: data.stats.pendingActions, icon: BellDot, color: 'pink', note: 'Reports requiring your attention' },
      ].map(({ label, value, icon: Icon, color, note }) => <article className="stat-card" key={label}><div><span>{label}</span><span className={`stat-icon ${color}`}><Icon size={18} /></span></div><strong>{value}</strong><small>{note}</small></article>)}</div>
      <div className="release-links"><Link to="/citizen/complaints">My reported issues</Link><Link to="/citizen/complaints?status=ASSIGNED">Assigned issues</Link><Link to="/citizen/complaints?status=RESOLVED">Resolved / Closed</Link></div>
      <div className="dashboard-columns"><section className="panel"><div className="panel-heading"><div><span className="eyebrow muted">FROM CONCERN TO A CLEAR RECORD</span><h2>Recent complaints</h2></div><button className="icon-btn" onClick={refresh} aria-label="Refresh complaints"><RefreshCw size={16} /></button></div>
        {data.recentComplaints.length ? <><ComplaintCards complaints={data.recentComplaints} /><Link className="panel-footer-link" to="/citizen/complaints">View all {data.stats.total} complaints <ArrowRight size={15} /></Link></> : <EmptyComplaints />}
      </section><aside className="dashboard-aside citizen-aside"><section className="panel report-invitation"><span className="feature-icon purple"><MapPin size={23} /></span><h2>See something that needs attention?</h2><p>Tell us what happened, add evidence, and pin the issue’s location.</p><Link className="text-link" to="/citizen/report">Make a report <ArrowRight size={15} /></Link></section>
        <section className="panel activity-panel"><div className="panel-heading"><h2>Recent activity</h2><Clock3 size={16} /></div>{data.recentComplaints.length ? data.recentComplaints.slice(0, 3).map(complaint => <Link className="activity-row" key={complaint.id} to={`/citizen/complaints/${complaint.complaintId}`}><span className="activity-dot" /><div><strong>#{complaint.complaintId} received</strong><p>{complaint.title}</p><time>{formatDate(complaint.createdAt, true)}</time></div></Link>) : <p className="activity-empty">Submission updates will appear here when you create a report.</p>}</section>
        <div className="privacy-note"><LockKeyhole size={17} /><p>Your reports and original uploads are public in the community feed. Internal work records have role-based access.</p></div>
      </aside></div>
      <div className="completion-strip"><span><CheckCircle2 size={15} />REPORTING AVAILABLE</span><p>Text analysis, department routing, and nearby duplicate matching are available.</p><Link to="/roadmap">View roadmap <ArrowRight size={15} /></Link></div>
    </>}
  </>;
}
