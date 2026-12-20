import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BellDot,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FilePlus2,
  LockKeyhole,
  MessageSquareText,
  PackageSearch,
  Plus,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import { ErrorPanel, Spinner } from '../components/ui';
import { RecentNotifications } from '../components/RecentNotifications';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { formatDate, statusLabel, type CitizenSummary, type Complaint } from '../types/complaints';
import { universityConfig } from '../universityConfig';

const RESOLVED_STATUSES = new Set(['SOLVED', 'CLOSED', 'REJECTED']);

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function IssueRow({ complaint, base }: { complaint: Complaint; base: string }) {
  const updated = complaint.updatedAt || complaint.createdAt;
  const statusClass = `status-${complaint.status.toLowerCase()}`;
  const locationText = complaint.location?.label || complaint.departmentName || complaint.category;

  return (
    <li className={`mru-issue-row ${complaint.citizenActionRequired ? 'needs-action' : ''}`}>
      <Link to={`${base}/complaints/${complaint.complaintId}`} className="mru-issue-link">
        <div className="mru-issue-main">
          <div className="mru-issue-head">
            <span className="mru-issue-id">#{complaint.complaintId}</span>
            <span className={`mru-status-pill ${statusClass}`}>{statusLabel(complaint.status)}</span>
            {complaint.citizenActionRequired && (
              <span className="mru-action-badge">
                <AlertCircle size={12} /> Action needed
              </span>
            )}
          </div>
          <h3 className="mru-issue-title">{complaint.title}</h3>
          <div className="mru-issue-meta">
            {locationText && <span>{locationText}</span>}
            {complaint.departmentName && locationText !== complaint.departmentName && (
              <span>{complaint.departmentName}</span>
            )}
            <span>Updated {formatDate(updated, true)}</span>
          </div>
        </div>
        <span className="mru-issue-cta">
          Details <ArrowRight size={14} />
        </span>
      </Link>
    </li>
  );
}

export default function CitizenDashboard() {
  const { user } = useAuth();
  const base = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty' : '/student';
  const summaryPath = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty/summary' : '/student/summary';
  const { data, error, loading, refresh } = useResource<CitizenSummary>(summaryPath, { pollMs: 3000 });
  const [issueFilter, setIssueFilter] = useState<'active' | 'all'>('active');

  const firstName = user?.name.split(' ')[0] || 'Student';
  const portalLabel = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? 'FACULTY PORTAL' : 'STUDENT PORTAL';

  const { activeIssues, allRecent } = useMemo(() => {
    const list = data?.recentComplaints ?? [];
    return {
      activeIssues: list.filter(item => !RESOLVED_STATUSES.has(item.status)),
      allRecent: list,
    };
  }, [data?.recentComplaints]);

  const displayedIssues = issueFilter === 'active' ? activeIssues : allRecent;

  const quickActions = [
    {
      to: `${base}/report`,
      label: 'Report an Issue',
      description: 'Submit IT, hostel, or facility tickets',
      icon: FilePlus2,
      accent: 'red',
    },
    {
      to: '/help',
      label: 'Help Center',
      description: 'FAQs, guides & quick-fix checklists',
      icon: BookOpen,
      accent: 'navy',
    },
    {
      to: '/lost-found',
      label: 'Lost & Found',
      description: 'Report or claim lost campus items',
      icon: PackageSearch,
      accent: 'gold',
    },
    {
      to: '/chat',
      label: 'Campus Assistant',
      description: 'Ask about Wi-Fi, ERP & campus rules',
      icon: MessageSquareText,
      accent: 'green',
    },
  ] as const;

  return (
    <div className="mru-dashboard">
      {/* Compact Institutional Welcome Header */}
      <section className="mru-welcome-bar" aria-label="Dashboard introduction">
        <div className="mru-welcome-copy">
          <span className="mru-eyebrow">
            {universityConfig.name} · {portalLabel}
          </span>
          <h1>
            {getTimeGreeting()}, {firstName}
          </h1>
          <p>
            Track your active campus tickets, review recent updates, or access university support services.
          </p>
        </div>
        <div className="mru-welcome-actions">
          <Link to={`${base}/report`} className="btn btn-mru-primary">
            <Plus size={16} />
            <span>Report an Issue</span>
          </Link>
        </div>
      </section>

      {/* Cohesive Quick Actions */}
      <section className="mru-quick-actions" aria-label="Quick actions">
        {quickActions.map(({ to, label, description, icon: Icon, accent }) => (
          <Link key={to} to={to} className="mru-action-card">
            <span className={`mru-action-icon accent-${accent}`}>
              <Icon size={18} strokeWidth={1.85} />
            </span>
            <div className="mru-action-text">
              <strong>{label}</strong>
              <span>{description}</span>
            </div>
            <ArrowRight size={15} className="mru-action-arrow" />
          </Link>
        ))}
      </section>

      {loading ? (
        <Spinner label="Loading your campus dashboard…" />
      ) : error ? (
        <ErrorPanel message={error} retry={refresh} />
      ) : data && (
        <>
          {/* Issue Status Overview */}
          <section className="mru-stats-strip" aria-label="Issue status overview">
            <article className="mru-stat-cell">
              <div className="mru-stat-top">
                <span>Total Issues</span>
                <ClipboardList size={16} />
              </div>
              <strong>{data.stats.total}</strong>
              <small>All submitted requests</small>
            </article>
            <article className="mru-stat-cell">
              <div className="mru-stat-top">
                <span>Open</span>
                <Clock3 size={16} />
              </div>
              <strong>{data.stats.open}</strong>
              <small>In review or in progress</small>
            </article>
            <article className="mru-stat-cell">
              <div className="mru-stat-top">
                <span>Solved / Closed</span>
                <CheckCircle2 size={16} className="text-success" />
              </div>
              <strong>{data.stats.resolved}</strong>
              <small>Completed campus issues</small>
            </article>
            <article className={`mru-stat-cell ${data.stats.pendingActions > 0 ? 'has-alert' : ''}`}>
              <div className="mru-stat-top">
                <span>Action Needed</span>
                <BellDot size={16} className={data.stats.pendingActions > 0 ? 'text-danger' : ''} />
              </div>
              <strong>{data.stats.pendingActions}</strong>
              <small>Awaiting your confirmation</small>
            </article>
          </section>

          {/* Main Operational Workspace: Active Issues + Notifications & Resources */}
          <div className="mru-workspace-grid">
            <div className="mru-workspace-primary">
              <section className="mru-panel" aria-label="My active issues">
                <div className="mru-panel-header">
                  <div className="mru-panel-title-group">
                    <h2>{issueFilter === 'active' ? 'My Active Issues' : 'Recent Issues'}</h2>
                    <span className="mru-count-pill">
                      {issueFilter === 'active' ? `${activeIssues.length} active` : `${allRecent.length} recent`}
                    </span>
                  </div>
                  <div className="mru-panel-actions">
                    <div className="mru-segmented" role="tablist" aria-label="Filter issues">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={issueFilter === 'active'}
                        className={issueFilter === 'active' ? 'is-active' : ''}
                        onClick={() => setIssueFilter('active')}
                      >
                        Active ({activeIssues.length})
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={issueFilter === 'all'}
                        className={issueFilter === 'all' ? 'is-active' : ''}
                        onClick={() => setIssueFilter('all')}
                      >
                        All ({allRecent.length})
                      </button>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={refresh}
                      aria-label="Refresh issues"
                      title="Refresh issues"
                    >
                      <RefreshCw size={15} />
                    </button>
                  </div>
                </div>

                {displayedIssues.length ? (
                  <>
                    <ul className="mru-issue-list">
                      {displayedIssues.map(complaint => (
                        <IssueRow key={complaint.id} complaint={complaint} base={base} />
                      ))}
                    </ul>
                    <div className="mru-panel-footer">
                      <Link className="mru-text-action" to={`${base}/complaints`}>
                        View all {data.stats.total} issues <ArrowRight size={14} />
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="mru-empty-state">
                    <CheckCircle2 size={24} />
                    <div>
                      <strong>
                        {issueFilter === 'active' && allRecent.length > 0
                          ? 'No active issues right now'
                          : 'No issues submitted yet'}
                      </strong>
                      <p>
                        {issueFilter === 'active' && allRecent.length > 0
                          ? 'All of your recent issues have been resolved or closed.'
                          : 'When you report a campus issue or request, its status and timeline will appear here.'}
                      </p>
                    </div>
                    {issueFilter === 'active' && allRecent.length > 0 ? (
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => setIssueFilter('all')}>
                        Show recent history
                      </button>
                    ) : (
                      <Link to={`${base}/report`} className="btn btn-secondary btn-small">
                        Report an Issue
                      </Link>
                    )}
                  </div>
                )}
              </section>
            </div>

            <aside className="mru-workspace-secondary">
              <RecentNotifications inboxPath={`${base}/notifications`} />

              {data.mentor && (
                <section className="mru-panel mru-mentor-card" aria-label="Assigned mentor">
                  <div className="mru-mentor-head">
                    <span className="mru-mentor-icon">
                      <UserCheck size={16} />
                    </span>
                    <div>
                      <span className="mru-eyebrow">Assigned Mentor</span>
                      <strong>{data.mentor.name}</strong>
                    </div>
                  </div>
                  <p className="mru-mentor-meta">
                    {data.mentor.email}
                    {data.mentor.department ? ` · ${data.mentor.department}` : ''}
                  </p>
                </section>
              )}

              <section className="mru-panel mru-resources-card" aria-label="Campus resources">
                <div className="mru-panel-header">
                  <h2>Campus Resources</h2>
                </div>
                <ul className="mru-resource-links">
                  <li>
                    <Link to={`${base}/map`}>
                      <Building2 size={15} />
                      <span>Issues by Block</span>
                      <ArrowRight size={14} />
                    </Link>
                  </li>
                  <li>
                    <Link to="/community">
                      <Users size={15} />
                      <span>Campus Feed</span>
                      <ArrowRight size={14} />
                    </Link>
                  </li>
                  <li>
                    <Link to="/help">
                      <BookOpen size={15} />
                      <span>Knowledge Base &amp; Checklists</span>
                      <ArrowRight size={14} />
                    </Link>
                  </li>
                </ul>
                <div className="mru-privacy-strip">
                  <LockKeyhole size={14} />
                  <span>
                    Confidential issues (ragging, counselling, grievances) are strictly private and hidden from campus feeds.
                  </span>
                </div>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
