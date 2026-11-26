import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, HardHat, ImagePlus, Loader2, MapPin, Play, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import { DirectResolution } from '../components/DirectResolution';
import { StatusBadge } from '../components/Complaints';
import { LocationMap } from '../components/LocationMap';
import { SlaCountdown, TaskHistory, WorkRecord } from '../components/Work';
import { formatDate, type Complaint } from '../types/complaints';

function PhotoUpload({ stage, busy, saved, upload }: { stage: 'BEFORE' | 'AFTER'; busy: boolean; saved: boolean; upload: (file: File, token: string) => Promise<boolean> }) {
  const [file, setFile] = useState<File | null>(null); const [preview, setPreview] = useState(''); const [error, setError] = useState('');
  const token = useRef(''); const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!file) { setPreview(''); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  const label = stage === 'BEFORE' ? 'Before photo' : 'After photo';
  return <form className="work-upload" onSubmit={event => { event.preventDefault(); if (file) void upload(file, token.current).then(ok => { if (ok) { setFile(null); if (input.current) input.current.value = ''; } }); }}>
    <label htmlFor={`photo-${stage}`}><ImagePlus size={20} /><strong>{saved ? `Replace ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}</strong><span>JPEG, PNG, or WebP · Up to 5 MB</span></label>
    <input id={`photo-${stage}`} ref={input} aria-label={label} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
      const next = event.target.files?.[0] || null; setError('');
      if (next && (!['image/jpeg', 'image/png', 'image/webp'].includes(next.type) || next.size > 5 * 1024 * 1024 || !next.size)) { setError('Choose a JPEG, PNG, or WebP image up to 5 MB.'); setFile(null); return; }
      token.current = crypto.randomUUID(); setFile(next);
    }} />
    {preview && <img className="work-upload-preview" src={preview} alt={`Selected ${label.toLowerCase()}`} />}
    {error && <p className="work-error" role="alert">{error}</p>}
    <button className="btn btn-secondary btn-small" disabled={busy || !file}>{busy ? <Loader2 className="spin" size={15} /> : <ImagePlus size={15} />}Save {label.toLowerCase()}</button>
  </form>;
}

function TaskBody({ initial, refresh, admin }: { initial: Complaint; refresh: () => void; admin: boolean }) {
  const [complaint, setComplaint] = useState(initial); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [notes, setNotes] = useState(''); const [resolutionNotes, setResolutionNotes] = useState('');
  useEffect(() => { if (!busy && !error) setComplaint(value => initial.workVersion >= value.workVersion ? initial : value); }, [initial, busy, error]);
  const requests = useRef(new Map<string, string>()); const toast = useToast();
  const before = complaint.workEvidence.some(item => item.stage === 'BEFORE'); const after = complaint.workEvidence.some(item => item.stage === 'AFTER');
  async function perform(action: string, note?: string, file?: File, stage?: 'BEFORE' | 'AFTER', fileToken?: string) {
    if (busy) return false;
    const key = JSON.stringify([complaint.id, complaint.workVersion, action, note, stage, fileToken]);
    if (!requests.current.has(key)) requests.current.set(key, crypto.randomUUID());
    const fields = { requestId: requests.current.get(key)!, expectedVersion: complaint.workVersion };
    let body: string | FormData;
    if (file && stage) { const form = new FormData(); form.set('requestId', fields.requestId); form.set('expectedVersion', String(fields.expectedVersion)); form.set('stage', stage); form.set('image', file); body = form; }
    else body = JSON.stringify({ ...fields, action, ...(note !== undefined ? { notes: note } : {}) });
    setBusy(true); setError('');
    try {
      const result = await api<{ complaint: Complaint }>(`/complaints/${complaint.complaintId}/${file ? 'work-evidence' : 'work'}`, { method: 'POST', body, timeoutMs: file ? 90000 : 12000 });
      setComplaint(result.complaint); toast(action === 'SUBMIT_RESOLUTION' ? 'Resolution submitted for administrator verification.' : 'Work update saved.'); return true;
    } catch (failure) { setError((failure as Error).message); return false; } finally { setBusy(false); }
  }
  return <>
    <div className="page-title complaint-detail-title"><div><span className="eyebrow muted">{admin ? 'ASSIGNMENT REVIEW' : 'FIELD TASK'} · #{complaint.complaintId}</span><h1>{complaint.title}</h1><p>{complaint.departmentName || 'Department not configured'} · {complaint.category || 'Uncategorized'}</p></div><StatusBadge status={complaint.status} /></div>
    <div className="task-detail-summary"><span className={`urgency-pill ${(complaint.urgencyLevel || 'LOW').toLowerCase()}`}>{complaint.urgencyLevel || 'Unrated'}</span><SlaCountdown deadline={complaint.slaDeadline} resolved={complaint.status === 'RESOLVED'} /><button className="text-link" disabled={busy} onClick={refresh}><RefreshCw size={14} />Refresh task</button></div>
    <div className="task-reporter-details">{complaint.citizenName && <span>Reported by: <strong>{complaint.citizenName}</strong></span>}<span>Submitted: <time dateTime={complaint.createdAt}>{formatDate(complaint.createdAt, true)}</time></span><Link className="text-link" to={`/community/reports/${complaint.complaintId}#discussion`}>Community discussion</Link></div>
    <div className="complaint-detail-layout"><div className="complaint-detail-main">
      <DirectResolution initial={complaint} onResolved={value => { setComplaint(value); refresh(); }} disabled={busy} onBusy={setBusy} />
      {!admin && <section className="panel work-actions"><div className="panel-heading"><div><span className="eyebrow muted">YOUR NEXT ACTION</span><h2>{complaint.status === 'ASSIGNED' ? 'Accept this assignment' : complaint.status === 'OFFICER_ACCEPTED' ? 'Document the starting point' : complaint.status === 'IN_PROGRESS' ? 'Record your progress' : complaint.status === 'RESOLVED' ? 'Issue resolved' : 'Submitted for review'}</h2></div><HardHat size={23} /></div>
        {error && <div className="work-error" role="alert"><p>{error}</p><button className="text-link" onClick={refresh} disabled={busy}>Refresh task</button></div>}
        {complaint.status === 'ASSIGNED' && <><p>Review the concern and location below, then accept responsibility for this task.</p><button className="btn btn-primary" disabled={busy} onClick={() => void perform('ACCEPT')}><CheckCircle2 size={17} />Accept assignment</button></>}
        {complaint.status === 'OFFICER_ACCEPTED' && <><p>Save a photo showing the issue before work begins. This becomes part of the verification record.</p><PhotoUpload stage="BEFORE" busy={busy} saved={before} upload={(file, token) => perform('EVIDENCE', undefined, file, 'BEFORE', token)} /><button className="btn btn-primary" disabled={busy || !before} onClick={() => void perform('START')}><Play size={16} />Start work</button>{!before && <p className="work-help">A saved before photo is required to start.</p>}</>}
        {['OFFICER_ACCEPTED', 'IN_PROGRESS'].includes(complaint.status) && <form className="work-note-form" onSubmit={event => { event.preventDefault(); void perform('NOTE', notes.trim()).then(ok => { if (ok) setNotes(''); }); }}><label htmlFor="work-notes">Add work notes</label><textarea id="work-notes" value={notes} onChange={event => setNotes(event.target.value)} disabled={busy} minLength={5} maxLength={2000} required rows={3} placeholder="What has been inspected or completed?" /><p className="work-help">Notes are visible to the reporting citizen and administrators.</p><button className="btn btn-secondary btn-small" disabled={busy || notes.trim().length < 5}>Save work note</button></form>}
        {complaint.status === 'IN_PROGRESS' && <>{complaint.resolutionReviews?.at(-1)?.decision === 'REJECTED' && <PhotoUpload stage="BEFORE" busy={busy} saved={before} upload={(file, token) => perform('EVIDENCE', undefined, file, 'BEFORE', token)} />}<PhotoUpload stage="AFTER" busy={busy} saved={after} upload={(file, token) => perform('EVIDENCE', undefined, file, 'AFTER', token)} /><form className="resolution-form" onSubmit={event => { event.preventDefault(); void perform('SUBMIT_RESOLUTION', resolutionNotes.trim()); }}><label htmlFor="resolution-notes">Resolution notes</label><textarea id="resolution-notes" value={resolutionNotes} onChange={event => setResolutionNotes(event.target.value)} disabled={busy} rows={4} minLength={20} maxLength={3000} required placeholder="Describe the work completed and the condition after the repair." /><div className="resolution-checks"><span className={before ? 'ready' : ''}><CheckCircle2 size={15} />Before photo</span><span className={after ? 'ready' : ''}><CheckCircle2 size={15} />After photo</span></div><button className="btn btn-primary" disabled={busy || !before || !after || resolutionNotes.trim().length < 20}><Send size={16} />Submit resolution</button><p className="work-help">The complaint remains open while an administrator reviews the evidence.</p></form></>}
        {['RESOLUTION_SUBMITTED', 'VERIFICATION_PENDING', 'RESOLVED'].includes(complaint.status) && <div className="work-review-note"><ShieldCheck size={22} /><p>{complaint.status === 'RESOLVED' ? complaint.resolutionMethod === 'VERIFIED' ? 'An administrator has verified this resolution.' : 'This issue has been resolved. The citizen and administrators have been notified.' : 'Your resolution and evidence are saved. Administrator verification is pending; final closure is unavailable to officers.'}</p></div>}
      </section>}
      {complaint.isDemo && <p className="work-review-note">Synthetic demonstration report and illustrated evidence.</p>}<WorkRecord complaint={complaint} />
      <section className="panel"><div className="panel-heading"><h2>The reported concern</h2><span className="category-chip">{complaint.category}</span></div><p className="complaint-description">{complaint.description}</p>{complaint.media.length > 0 && <div className="evidence-gallery task-citizen-evidence">{complaint.media.map(media => media.kind === 'image' ? <a key={media.id} href={media.url} target="_blank" rel="noreferrer"><img src={media.url} alt={media.originalName} /></a> : <video key={media.id} src={media.url} controls preload="metadata" />)}</div>}</section>
      <section className="panel complaint-location-panel"><div className="panel-heading"><h2>Issue location</h2><MapPin size={18} /></div><p className="complaint-place"><MapPin size={16} />{complaint.location.label}</p><LocationMap value={complaint.location} /><p className="work-help">{complaint.location.latitude.toFixed(6)}, {complaint.location.longitude.toFixed(6)}</p></section>
    </div><aside className="complaint-detail-aside"><TaskHistory complaint={complaint} />{admin && <section className="panel"><h2>Assignment controls</h2><p className="work-help">Choose or change an officer from the assignment desk while the task is unaccepted.</p><Link className="btn btn-secondary btn-small" to="/admin/assignments">Open assignment desk</Link>{complaint.resolution && <p className="work-help">The evidence is ready for review. Review this resolution from the verification queue.</p>}</section>}</aside></div>
  </>;
}

export default function OfficerTask() {
  const { id } = useParams(); const { user } = useAuth(); const admin = user!.role === 'ADMIN';
  const resource = useResource<{ complaint: Complaint }>(`${admin ? '/complaints' : '/officer/tasks'}/${encodeURIComponent(id || '')}`, { pollMs: 3000 });
  return <><Link to={admin ? '/admin/assignments' : '/officer/tasks'} className="back-link report-back"><ArrowLeft size={15} />{admin ? 'Back to assignment desk' : 'Back to my assignments'}</Link>{resource.loading ? <Spinner label="Loading task…" /> : resource.error && !resource.data ? <ErrorPanel message={resource.error} retry={resource.refresh} title="Task unavailable." /> : resource.data && <TaskBody key={resource.data.complaint.id} initial={resource.data.complaint} refresh={resource.refresh} admin={admin} />}</>;
}
