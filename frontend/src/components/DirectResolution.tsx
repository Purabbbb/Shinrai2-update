import { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';
import { useToast } from './ui';
import type { Complaint } from '../types/complaints';

export function DirectResolution({ initial, onResolved, disabled = false, onBusy }: { initial: Complaint; onResolved: (value: Complaint) => void; disabled?: boolean; onBusy?: (value: boolean) => void }) {
  const [record, setRecord] = useState(initial); const [notes, setNotes] = useState(''); const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState(''); const [error, setError] = useState(''); const [fileError, setFileError] = useState(''); const [busy, setBusy] = useState(false);
  const fileToken = useRef(''); const pending = useRef<{ key: string; requestId: string; expectedVersion: number } | null>(null); const toast = useToast();
  useEffect(() => { if (!pending.current && !busy) setRecord(old => initial.workVersion >= old.workVersion ? initial : old); }, [initial, busy]);
  useEffect(() => { if (!file) { setPreview(''); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  if (record.parentComplaintId || !record.officerId || record.analysisState !== 'COMPLETE' || !['ASSIGNED', 'OFFICER_ACCEPTED', 'IN_PROGRESS'].includes(record.status) || record.resolutionReviews.at(-1)?.decision === 'REJECTED') return null;
  async function resolve() {
    if (busy || disabled || fileError) return; const key = JSON.stringify([record.id, notes.trim(), fileToken.current]);
    if (pending.current?.key !== key) pending.current = { key, requestId: crypto.randomUUID(), expectedVersion: record.workVersion };
    const { requestId, expectedVersion } = pending.current; let body: string | FormData;
    if (file) { const form = new FormData(); form.set('requestId', requestId); form.set('expectedVersion', String(expectedVersion)); form.set('notes', notes.trim()); form.set('proof', file); body = form; }
    else body = JSON.stringify({ requestId, expectedVersion, notes: notes.trim() });
    setBusy(true); onBusy?.(true); setError('');
    try { const result = await api<{ complaint: Complaint }>(`/complaints/${record.complaintId}/resolve`, { method: 'POST', body, timeoutMs: file ? 90000 : 12000 });
      pending.current = null; setRecord(result.complaint); onResolved(result.complaint); toast('Issue resolved. Citizen and administrator notifications are queued.');
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); onBusy?.(false); }
  }
  return <section className="panel admin-panel direct-resolution"><div className="panel-heading"><div><span className="eyebrow muted">COMPLETE THIS ISSUE</span><h2>Mark issue resolved</h2></div><CheckCircle2 size={23} /></div>
    <p className="work-help">Confirm that the issue has been solved. This closes it and notifies the citizen and administrators. You can also use the evidence and verification workflow below when a review is needed.</p>
    <form onSubmit={event => { event.preventDefault(); void resolve(); }}><fieldset disabled={busy || disabled}>
      <label htmlFor="direct-resolution-notes">Resolution notes (optional)</label><textarea id="direct-resolution-notes" rows={3} maxLength={3000} value={notes} onChange={event => setNotes(event.target.value)} />
      <label htmlFor="resolution-proof">Proof image (optional)</label><input id="resolution-proof" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => { const next = event.target.files?.[0] || null;
        if (next && (!['image/jpeg', 'image/png', 'image/webp'].includes(next.type) || next.size > 5 * 1024 * 1024 || !next.size)) { setFileError('Choose a JPEG, PNG or WebP up to 5 MB, or clear the proof selection.'); setFile(null); event.target.value = ''; return; }
        setFileError(''); setError(''); fileToken.current = crypto.randomUUID(); setFile(next); }} />
      {fileError && <p role="alert">{fileError} <button type="button" className="text-link" onClick={() => { setFileError(''); setFile(null); fileToken.current = ''; }}>Continue without proof</button></p>}
      {preview && <img className="work-upload-preview" src={preview} alt="Selected resolution proof" />}<button className="btn btn-primary" type="submit" disabled={!!fileError}>{busy ? 'Saving resolution...' : 'Mark as resolved'}</button>
    </fieldset></form>{error && <div className="work-error" role="alert"><p>{error} Your notes and proof are retained. Retry to recover a lost response.</p><button className="text-link" onClick={() => { pending.current = null; setRecord(initial); setError(''); }}>Use latest record</button></div>}
  </section>;
}
