import { Link } from 'react-router-dom';
import { ArrowRight, BellDot, BookOpen, CheckCircle2, ClipboardList, Clock3, LockKeyhole, MessageSquareText, PackageSearch, Plus, RefreshCw, UserCheck } from 'lucide-react';
import { ComplaintCards, EmptyComplaints } from '../components/Complaints';
import { ErrorPanel, Spinner } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { formatDate, type CitizenSummary } from '../types/complaints';
import { RecentNotifications } from '../components/RecentNotifications';
import { universityConfig } from '../universityConfig';

export default function CitizenDashboard() {
  const { user } = useAuth();
  const base = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty' : '/student';
  const summaryPath = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty/summary' : '/student/summary';
  const { data, error, loading, refresh } = useResource<CitizenSummary>(summaryPath, { pollMs: 3000 });

  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow muted">{universityConfig.name.toUpperCase()} · CAMPUS HELPDESK</span>
          <h1>Welcome, {user!.name.split(' ')[0]}<span className="title-period">.</span></h1>
          <p>Report issues, browse the Knowledge Base, check Lost &amp; Found, or ask the Campus Assistant.</p>
        </div>
        <Link to={`${base}/report`} className="btn btn-primary"><Plus size={17} />Report new issue</Link>
      </div>

      <div className="release-links" style={{ marginBottom: '1rem' }}>
        <Link to={`${base}/report`}><Plus size={14} /> Report Issue / Request</Link>
        <Link to="/help"><BookOpen size={14} /> Help Center (KB)</Link>
        <Link to="/lost-found"><PackageSearch size={14} /> Lost &amp; Found</Link>
        <Link to="/chat"><MessageSquareText size={14} /> Ask Campus Assistant</Link>
      </div>

      <RecentNotifications inboxPath={`${base}/notifications`} />

      {loading ? <Spinner label="Loading your campus dashboard…" /> : error ? <ErrorPanel message={error} retry={refresh} /> : data && (
        <>
          {data.mentor && (
            <div className="work-review-note" style={{ marginBottom: '1rem' }}>
              <UserCheck size={18} />
              <p><strong>Assigned Mentor:</strong> {data.mentor.name} ({data.mentor.email}){data.mentor.department ? ` · ${data.mentor.department}` : ''}</p>
            </div>
          )}

          <div className="stats-grid citizen-stats">
            {[
              { label: 'My issues', value: data.stats.total, icon: ClipboardList, color: 'purple', note: 'All issues and requests submitted' },
              { label: 'Open issues', value: data.stats.open, icon: Clock3, color: 'blue', note: 'Awaiting mentor or department action' },
              { label: 'Solved / Closed', value: data.stats.resolved, icon: CheckCircle2, color: 'green', note: 'Resolved campus issues' },
              { label: 'Action needed', value: data.stats.pendingActions, icon: BellDot, color: 'pink', note: 'Confirm resolution or add details' },
            ].map(({ label, value, icon: Icon, color, note }) => (
              <article className="stat-card" key={label}>
                <div><span>{label}</span><span className={`stat-icon ${color}`}><Icon size={18} /></span></div>
                <strong>{value}</strong>
                <small>{note}</small>
              </article>
            ))}
          </div>

          <div className="dashboard-columns">
            <section className="panel">
              <div className="panel-heading">
                <div><span className="eyebrow muted">RECENT SUBMISSIONS</span><h2>My recent issues</h2></div>
                <button className="icon-btn" onClick={refresh} aria-label="Refresh issues"><RefreshCw size={16} /></button>
              </div>
              {data.recentComplaints.length ? (
                <>
                  <ComplaintCards complaints={data.recentComplaints} />
                  <Link className="panel-footer-link" to={`${base}/complaints`}>View all {data.stats.total} issues <ArrowRight size={15} /></Link>
                </>
              ) : <EmptyComplaints />}
            </section>

            <aside className="dashboard-aside citizen-aside">
              <section className="panel report-invitation">
                <span className="feature-icon purple"><BookOpen size={23} /></span>
                <h2>Need quick help?</h2>
                <p>Check the Knowledge Base or ask the Campus Assistant before raising a ticket.</p>
                <Link className="text-link" to="/help">Open Help Center <ArrowRight size={15} /></Link>
              </section>

              <section className="panel activity-panel">
                <div className="panel-heading"><h2>Recent activity</h2><Clock3 size={16} /></div>
                {data.recentComplaints.length ? data.recentComplaints.slice(0, 3).map(complaint => (
                  <Link className="activity-row" key={complaint.id} to={`${base}/complaints/${complaint.complaintId}`}>
                    <span className="activity-dot" />
                    <div>
                      <strong>#{complaint.complaintId} · {complaint.status.replaceAll('_', ' ')}</strong>
                      <p>{complaint.title}</p>
                      <time>{formatDate(complaint.createdAt, true)}</time>
                    </div>
                  </Link>
                )) : <p className="activity-empty">Updates will appear here when you submit an issue.</p>}
              </section>

              <div className="privacy-note">
                <LockKeyhole size={17} />
                <p>Confidential issues (harassment/ragging, counselling, grievance) are strictly private and hidden from public feeds.</p>
              </div>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
