import { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';
import { useToast } from './ui';
import type { Complaint } from '../types/complaints';

export function DirectResolution({ initial, onResolved, disabled = false, onBusy }: { initial: Complaint; onResolved: (value: Complaint) => void; disabled?: boolean; onBusy?: (value: boolean) => void }) {
  const [record, setRecord] = useState(initial);
  const [notes, setNotes] = useState('');
  const [suggestAsFaq, setSuggestAsFaq] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ key: string; requestId: string; expectedVersion: number } | null>(null);
  const toast = useToast();

  useEffect(() => { if (!pending.current && !busy) setRecord(old => initial.workVersion >= old.workVersion ? initial : old); }, [initial, busy]);

  if (record.parentComplaintId || !['FORWARDED', 'ACCEPTED', 'IN_PROGRESS', 'ESCALATED', 'REOPENED'].includes(record.status)) return null;

  async function resolve() {
    if (busy || disabled || notes.trim().length < 10) return;
    const key = JSON.stringify([record.id, notes.trim(), suggestAsFaq]);
    if (pending.current?.key !== key) pending.current = { key, requestId: crypto.randomUUID(), expectedVersion: record.workVersion };
    const { requestId, expectedVersion } = pending.current;
    let body: string | FormData;
    if (file) {
      const form = new FormData();
      form.set('requestId', requestId);
      form.set('expectedVersion', String(expectedVersion));
      form.set('notes', notes.trim());
      form.set('suggestAsFaq', String(suggestAsFaq));
      form.set('proof', file);
      body = form;
    } else {
      body = JSON.stringify({ requestId, expectedVersion, notes: notes.trim(), suggestAsFaq });
    }
    setBusy(true);
    onBusy?.(true);
    setError('');
    try {
      const result = await api<{ complaint: Complaint }>(`/complaints/${record.complaintId}/resolve`, { method: 'POST', body, timeoutMs: file ? 90000 : 12000 });
      pending.current = null;
      setRecord(result.complaint);
      onResolved(result.complaint);
      toast('Issue marked SOLVED.');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }

  return (
    <section className="panel admin-panel direct-resolution">
      <div className="panel-heading"><div><span className="eyebrow muted">QUICK RESOLUTION</span><h2>Mark Issue Solved</h2></div><CheckCircle2 size={23} /></div>
      <form onSubmit={e => { e.preventDefault(); void resolve(); }}>
        <fieldset disabled={busy || disabled}>
          <label htmlFor="direct-resolution-notes">Resolution notes (required, min 10 chars)</label>
          <textarea id="direct-resolution-notes" rows={3} minLength={10} maxLength={3000} required value={notes} onChange={e => setNotes(e.target.value)} />
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0.4rem 0' }}>
            <input type="checkbox" checked={suggestAsFaq} onChange={e => setSuggestAsFaq(e.target.checked)} />
            Suggest as Knowledge Base FAQ
          </label>
          <label htmlFor="resolution-proof">After photo (optional)</label>
          <input id="resolution-proof" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] || null)} />
          <button className="btn btn-primary" type="submit" disabled={notes.trim().length < 10}>{busy ? 'Saving…' : 'Mark Solved'}</button>
        </fieldset>
      </form>
      {error && <div className="work-error" role="alert"><p>{error}</p></div>}
    </section>
  );
}
