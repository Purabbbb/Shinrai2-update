import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Building2, CheckCircle2, HardHat, ImagePlus, Loader2, Play, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import { DirectResolution } from '../components/DirectResolution';
import { StatusBadge } from '../components/Complaints';
import { SlaCountdown, TaskHistory, WorkRecord } from '../components/Work';
import { formatDate, type Complaint } from '../types/complaints';

function PhotoUpload({ stage, busy, saved, upload }: { stage: 'BEFORE' | 'AFTER'; busy: boolean; saved: boolean; upload: (file: File, token: string) => Promise<boolean> }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const token = useRef('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const label = stage === 'BEFORE' ? 'Before photo' : 'After photo';
  return (
    <form className="work-upload" onSubmit={e => { e.preventDefault(); if (file) void upload(file, token.current).then(ok => { if (ok) { setFile(null); if (input.current) input.current.value = ''; } }); }}>
      <label htmlFor={`photo-${stage}`}><ImagePlus size={20} /><strong>{saved ? `Replace ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}</strong><span>JPEG, PNG, or WebP · Up to 5 MB</span></label>
      <input id={`photo-${stage}`} ref={input} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => {
        const next = e.target.files?.[0] || null;
        setError('');
        if (next && (!['image/jpeg', 'image/png', 'image/webp'].includes(next.type) || next.size > 5 * 1024 * 1024 || !next.size)) {
          setError('Choose a JPEG, PNG, or WebP image up to 5 MB.');
          setFile(null);
          return;
        }
        token.current = crypto.randomUUID();
        setFile(next);
      }} />
      {preview && <img className="work-upload-preview" src={preview} alt={`Selected ${label.toLowerCase()}`} />}
      {error && <p className="work-error" role="alert">{error}</p>}
      <button className="btn btn-secondary btn-small" disabled={busy || !file}>{busy ? <Loader2 className="spin" size={15} /> : <ImagePlus size={15} />}Save {label.toLowerCase()}</button>
    </form>
  );
}

function TaskBody({ initial, refresh, admin }: { initial: Complaint; refresh: () => void; admin: boolean }) {
  const [complaint, setComplaint] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [notSolvedReason, setNotSolvedReason] = useState('');
  const [suggestAsFaq, setSuggestAsFaq] = useState(false);

  useEffect(() => { if (!busy && !error) setComplaint(v => initial.workVersion >= v.workVersion ? initial : v); }, [initial, busy, error]);
  const requests = useRef(new Map<string, string>());
  const toast = useToast();
  const before = complaint.workEvidence.some(item => item.stage === 'BEFORE');
  const after = complaint.workEvidence.some(item => item.stage === 'AFTER');

  async function perform(action: string, note?: string, file?: File, stage?: 'BEFORE' | 'AFTER', fileToken?: string) {
    if (busy) return false;
    const key = JSON.stringify([complaint.id, complaint.workVersion, action, note, stage, fileToken, suggestAsFaq]);
    if (!requests.current.has(key)) requests.current.set(key, crypto.randomUUID());
    const fields = { requestId: requests.current.get(key)!, expectedVersion: complaint.workVersion };
    let body: string | FormData;
    if (file && stage) {
      const form = new FormData();
      form.set('requestId', fields.requestId);
      form.set('expectedVersion', String(fields.expectedVersion));
      form.set('stage', stage);
      form.set('image', file);
      body = form;
    } else {
      body = JSON.stringify({ ...fields, action, ...(note !== undefined ? { notes: note } : {}), ...(action === 'SOLVED' ? { suggestAsFaq } : {}) });
    }
    setBusy(true);
    setError('');
    try {
      const result = await api<{ complaint: Complaint }>(`/complaints/${complaint.complaintId}/${file ? 'work-evidence' : 'work'}`, {
        method: 'POST',
        body,
        timeoutMs: file ? 90000 : 12000,
      });
      setComplaint(result.complaint);
      toast(`Updated issue ${complaint.complaintId}.`);
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const isClosed = ['SOLVED', 'CLOSED', 'REJECTED'].includes(complaint.status);

  return (
    <>
      <div className="page-title complaint-detail-title">
        <div>
          <span className="eyebrow muted">{admin ? 'ADMIN REVIEW' : 'DEPARTMENT TASK'} · #{complaint.complaintId}</span>
          <h1>{complaint.title}</h1>
          <p>{complaint.departmentName || 'Department'} · {complaint.category || 'General'}</p>
        </div>
        <StatusBadge status={complaint.status} />
      </div>

      <div className="task-detail-summary">
        <span className={`urgency-pill ${(complaint.urgencyLevel || 'LOW').toLowerCase()}`}>{complaint.urgencyLevel || 'MEDIUM'}</span>
        <SlaCountdown deadline={complaint.slaDeadline} resolved={isClosed} />
        <button className="text-link" disabled={busy} onClick={refresh}><RefreshCw size={14} />Refresh</button>
      </div>

      <div className="task-reporter-details">
        {complaint.studentName && <span>Reported by: <strong>{complaint.studentName}</strong></span>}
        <span>Submitted: <time dateTime={complaint.createdAt}>{formatDate(complaint.createdAt, true)}</time></span>
      </div>

      <div className="complaint-detail-layout">
        <div className="complaint-detail-main">
          <DirectResolution initial={complaint} onResolved={v => { setComplaint(v); refresh(); }} disabled={busy} onBusy={setBusy} />

          {!admin && !isClosed && (
            <section className="panel work-actions">
              <div className="panel-heading"><div><span className="eyebrow muted">WORKFLOW ACTIONS</span><h2>Department Resolution</h2></div><HardHat size={23} /></div>
              {error && <div className="work-error" role="alert"><p>{error}</p></div>}

              {['FORWARDED', 'ESCALATED', 'REOPENED'].includes(complaint.status) && (
                <button className="btn btn-primary" disabled={busy} onClick={() => void perform('ACCEPT')}><CheckCircle2 size={17} />Accept Issue</button>
              )}

              {complaint.status === 'ACCEPTED' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <PhotoUpload stage="BEFORE" busy={busy} saved={before} upload={(file, token) => perform('EVIDENCE', undefined, file, 'BEFORE', token)} />
                  <button className="btn btn-primary" disabled={busy} onClick={() => void perform('START')}><Play size={16} />Start Work (In Progress)</button>
                </div>
              )}

              {['ACCEPTED', 'IN_PROGRESS', 'ESCALATED', 'REOPENED'].includes(complaint.status) && (
                <form className="work-note-form" onSubmit={e => { e.preventDefault(); void perform('NOTE', notes.trim()).then(ok => { if (ok) setNotes(''); }); }}>
                  <label htmlFor="work-notes">Add work note</label>
                  <textarea id="work-notes" value={notes} onChange={e => setNotes(e.target.value)} disabled={busy} minLength={5} maxLength={2000} required rows={2} placeholder="Progress update..." />
                  <button className="btn btn-secondary btn-small" disabled={busy || notes.trim().length < 5}>Save work note</button>
                </form>
              )}

              {['IN_PROGRESS', 'ACCEPTED', 'FORWARDED', 'ESCALATED', 'REOPENED'].includes(complaint.status) && (
                <div style={{ display: 'grid', gap: '1rem', marginTop: '0.75rem' }}>
                  <PhotoUpload stage="AFTER" busy={busy} saved={after} upload={(file, token) => perform('EVIDENCE', undefined, file, 'AFTER', token)} />
                  <form className="resolution-form" onSubmit={e => { e.preventDefault(); void perform('SOLVED', resolutionNotes.trim()); }}>
                    <label htmlFor="resolution-notes">Mark SOLVED (resolution note required)</label>
                    <textarea id="resolution-notes" value={resolutionNotes} onChange={e => setResolutionNotes(e.target.value)} disabled={busy} rows={3} minLength={10} maxLength={3000} required placeholder="Describe what was fixed or resolved..." />
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}>
                      <input type="checkbox" checked={suggestAsFaq} onChange={e => setSuggestAsFaq(e.target.checked)} />
                      Suggest this resolution as a Knowledge Base FAQ
                    </label>
                    <button className="btn btn-primary" disabled={busy || resolutionNotes.trim().length < 10}><Send size={16} />Mark Solved</button>
                  </form>

                  <form className="resolution-form" onSubmit={e => { e.preventDefault(); void perform('NOT_SOLVED', notSolvedReason.trim()); }} style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem' }}>
                    <label htmlFor="not-solved-reason">Cannot resolve? Mark NOT SOLVED (auto-escalates to Head / Admin)</label>
                    <textarea id="not-solved-reason" value={notSolvedReason} onChange={e => setNotSolvedReason(e.target.value)} disabled={busy} rows={2} minLength={10} required placeholder="Explain why this could not be solved (escalates immediately)..." />
                    <button className="btn btn-secondary" disabled={busy || notSolvedReason.trim().length < 10}><AlertTriangle size={16} />Mark Not Solved &amp; Escalate</button>
                  </form>
                </div>
              )}
            </section>
          )}

          {isClosed && (
            <div className="work-review-note">
              <ShieldCheck size={22} />
              <p>This issue is currently <strong>{complaint.status}</strong>.</p>
            </div>
          )}

          <WorkRecord complaint={complaint} />
          <section className="panel">
            <div className="panel-heading"><h2>Reported Issue</h2><span className="category-chip">{complaint.category}</span></div>
            <p className="complaint-description">{complaint.description}</p>
          </section>
          <section className="panel complaint-location-panel">
            <div className="panel-heading"><h2>Campus Location</h2><Building2 size={18} /></div>
            <p className="complaint-place"><Building2 size={16} />{complaint.location.label}</p>
          </section>
        </div>

        <aside className="complaint-detail-aside"><TaskHistory complaint={complaint} /></aside>
      </div>
    </>
  );
}

export default function OfficerTask() {
  const { id } = useParams();
  const { user } = useAuth();
  const admin = user!.role === 'ADMIN';
  const resource = useResource<{ complaint: Complaint }>(`${admin ? '/complaints' : '/staff/tasks'}/${encodeURIComponent(id || '')}`, { pollMs: 3000 });
  return (
    <>
      <Link to={admin ? '/admin/assignments' : '/staff/tasks'} className="back-link report-back">
        <ArrowLeft size={15} />{admin ? 'Back to routing desk' : 'Back to department queue'}
      </Link>
      {resource.loading ? <Spinner label="Loading issue…" /> : resource.error && !resource.data ? <ErrorPanel message={resource.error} retry={resource.refresh} title="Issue unavailable." /> : resource.data && (
        <TaskBody key={resource.data.complaint.id} initial={resource.data.complaint} refresh={resource.refresh} admin={admin} />
      )}
    </>
  );
}
