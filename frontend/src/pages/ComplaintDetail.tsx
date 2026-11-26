import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Building2, CalendarDays, Check, CheckCircle2, Clock3, ImageOff, LockKeyhole, Paperclip, RotateCcw } from 'lucide-react';
import { AnalysisPanel } from '../components/AnalysisPanel';
import { WorkRecord } from '../components/Work';
import { StatusBadge } from '../components/Complaints';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { fileSize, formatDate, type Complaint, type Evidence } from '../types/complaints';

function EvidenceCard({ media }: { media: Evidence }) {
  const [failed, setFailed] = useState(false);
  return (
    <article className="evidence-card">
      {failed ? (
        <div className="evidence-unavailable"><ImageOff size={23} /><span>This attachment could not be loaded.</span></div>
      ) : media.kind === 'image' ? (
        <a href={media.url} target="_blank" rel="noreferrer"><img src={media.url} alt={media.originalName} onError={() => setFailed(true)} /></a>
      ) : (
        <video src={media.url} controls preload="metadata" onError={() => setFailed(true)} />
      )}
      <div>
        <span><strong>{media.originalName}</strong><small>{fileSize(media.size)}</small></span>
        <a className="icon-btn" href={media.url} target="_blank" rel="noreferrer" aria-label={`Open ${media.originalName}`}><ArrowUpRight size={16} /></a>
      </div>
    </article>
  );
}

export default function ComplaintDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const toast = useToast();
  const { data, error, loading, refresh } = useResource<{ complaint: Complaint }>(`/complaints/${encodeURIComponent(id || '')}`, { pollMs: 3000 });
  const complaint = data?.complaint;
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const base = user?.role === 'MENTOR' ? '/mentor' : user?.role === 'FACULTY' ? '/faculty' : '/student';

  async function reporterAction(action: 'RESUBMIT' | 'CONFIRM_CLOSE' | 'REOPEN') {
    if (!complaint) return;
    setBusy(true);
    setActionError('');
    try {
      await api(`/complaints/${complaint.complaintId}/reporter-action`, {
        method: 'POST',
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          expectedVersion: complaint.workVersion,
          action,
          ...(note.trim() ? { note: note.trim() } : {}),
        }),
      });
      toast(action === 'CONFIRM_CLOSE' ? 'Issue confirmed and closed.' : action === 'REOPEN' ? 'Issue reopened and escalated.' : 'Details resubmitted.');
      setNote('');
      refresh();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link to={`${base}/${user?.role === 'MENTOR' ? 'queue' : 'complaints'}`} className="back-link report-back">
        <ArrowLeft size={15} /> Back to issues
      </Link>

      {loading ? <Spinner label="Loading issue…" /> : error ? <ErrorPanel message={error} retry={refresh} title="Issue unavailable." /> : complaint && (
        <>
          {(location.state as { submitted?: boolean } | null)?.submitted && (
            <div className="submission-success" role="status">
              <CheckCircle2 size={24} />
              <div><strong>Your issue has been submitted.</strong><p>Reference #{complaint.complaintId} is saved.</p></div>
              <Check size={20} />
            </div>
          )}

          <div className="page-title complaint-detail-title">
            <div>
              <span className="eyebrow muted">ISSUE #{complaint.complaintId} {complaint.isConfidential ? '· CONFIDENTIAL' : ''}</span>
              <h1>{complaint.title}</h1>
              <p><CalendarDays size={14} />Submitted {formatDate(complaint.createdAt, true)}</p>
            </div>
            <StatusBadge status={complaint.status} />
          </div>

          {user?.id === complaint.studentId && ['RETURNED_TO_REPORTER', 'SOLVED', 'CLOSED'].includes(complaint.status) && (
            <section className="panel" style={{ padding: '1rem', marginBottom: '1rem', borderColor: '#0d9488' }}>
              <h3>
                {complaint.status === 'RETURNED_TO_REPORTER' && 'Your mentor requested more details'}
                {complaint.status === 'SOLVED' && 'Department marked this issue SOLVED — Please confirm or reopen'}
                {complaint.status === 'CLOSED' && 'Issue Closed — Need to reopen?'}
              </h3>
              {actionError && <div className="form-error" style={{ marginTop: '0.5rem' }}>{actionError}</div>}
              <textarea
                rows={2}
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder={complaint.status === 'RETURNED_TO_REPORTER' ? 'Add the requested details...' : 'Optional comment (required if reopening, min 10 chars)...'}
                style={{ width: '100%', marginTop: '0.5rem' }}
              />
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                {complaint.status === 'RETURNED_TO_REPORTER' && (
                  <button type="button" className="btn btn-primary btn-small" disabled={busy || note.trim().length < 5} onClick={() => void reporterAction('RESUBMIT')}>
                    Resubmit with Details
                  </button>
                )}
                {complaint.status === 'SOLVED' && (
                  <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => void reporterAction('CONFIRM_CLOSE')}>
                    <CheckCircle2 size={15} /> Confirm Solved &amp; Close
                  </button>
                )}
                {['SOLVED', 'CLOSED'].includes(complaint.status) && (
                  <button type="button" className="btn btn-secondary btn-small" disabled={busy || note.trim().length < 10} onClick={() => void reporterAction('REOPEN')}>
                    <RotateCcw size={15} /> Reopen &amp; Escalate
                  </button>
                )}
              </div>
            </section>
          )}

          <AnalysisPanel complaint={complaint} onChange={() => refresh()} />

          <div className="complaint-detail-layout">
            <div className="complaint-detail-main">
              <WorkRecord complaint={complaint} />
              <section className="panel">
                <div className="panel-heading"><h2>Issue details</h2><span className="category-chip">{complaint.category || 'General'}</span></div>
                <p className="complaint-description">{complaint.description}</p>
                <div className="complaint-facts">
                  <div><span>Issue ID</span><strong>#{complaint.complaintId}</strong></div>
                  <div><span>Department</span><strong>{complaint.departmentName || 'Pending routing'}</strong></div>
                  <div><span>Escalation Level</span><strong>Level {complaint.escalationLevel || 0}</strong></div>
                </div>
              </section>

              <section className="panel">
                <div className="panel-heading"><h2>Attachments</h2><Paperclip size={18} /></div>
                {complaint.media.length ? (
                  <div className="evidence-gallery">{complaint.media.map(media => <EvidenceCard key={media.id} media={media} />)}</div>
                ) : <p className="no-evidence">No images or files were attached.</p>}
              </section>

              <section className="panel complaint-location-panel">
                <div className="panel-heading"><h2>Campus Location</h2><Building2 size={18} /></div>
                <div className="complaint-location-label"><Building2 size={18} /><strong>{complaint.location.label}</strong></div>
                <div className="location-facts">
                  <div><span>Block</span><strong>{complaint.location.blockName || 'Campus-wide'}</strong></div>
                  <div><span>Floor</span><strong>{complaint.location.floor || '—'}</strong></div>
                  <div><span>Room / Area</span><strong>{complaint.location.roomOrArea || '—'}</strong></div>
                </div>
              </section>
            </div>

            <aside className="complaint-detail-aside">
              <section className="panel timeline-panel">
                <div className="panel-heading"><h2>Issue Timeline</h2><Clock3 size={18} /></div>
                <ol className="complaint-timeline">
                  {complaint.events.map(event => (
                    <li key={event.id}>
                      <span><Check size={15} /></span>
                      <div>
                        <strong>{event.type.replaceAll('_', ' ')}</strong>
                        <p>{event.message}</p>
                        <time dateTime={event.createdAt}>{formatDate(event.createdAt, true)}</time>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              <section className="panel report-next-panel">
                <LockKeyhole size={23} />
                <h2>Full audit trail</h2>
                <p>Every mentor review, department action, and escalation is logged on this timeline.</p>
                <Link className="text-link" to={`${base}/${user?.role === 'MENTOR' ? 'queue' : 'complaints'}`}>View all issues <ArrowUpRight size={15} /></Link>
              </section>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
