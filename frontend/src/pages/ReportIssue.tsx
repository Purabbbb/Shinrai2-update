import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, CheckCircle2, Loader2, Send, ShieldAlert } from 'lucide-react';
import { CrisisBanner, type CrisisHelplines } from '../components/CrisisBanner';
import { useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import type { CampusBlock, Complaint, IssueType } from '../types/complaints';

interface SuggestedArticle {
  _id: string;
  title: string;
  body: string;
  issueGroup: string;
}

export default function ReportIssue() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const initialPrefillTitle = (() => {
    const fromParam = searchParams.get('title');
    if (fromParam) return fromParam;
    const stateTitle = (location.state as { prefillTitle?: string } | null)?.prefillTitle;
    if (stateTitle) return stateTitle;
    try {
      const stored = sessionStorage.getItem('shinrai_prefill_issue');
      if (stored) {
        sessionStorage.removeItem('shinrai_prefill_issue');
        return stored;
      }
    } catch {
      // ignore storage errors
    }
    return '';
  })();

  const [issueTypes, setIssueTypes] = useState<IssueType[]>([]);
  const [blocks, setBlocks] = useState<CampusBlock[]>([]);
  const [selectedTypeId, setSelectedTypeId] = useState('');
  const [title, setTitle] = useState(initialPrefillTitle);
  const [description, setDescription] = useState('');
  const [blockId, setBlockId] = useState('');
  const [floor, setFloor] = useState('');
  const [roomOrArea, setRoomOrArea] = useState('');
  const [landmark, setLandmark] = useState('');
  const [extraFields, setExtraFields] = useState<Record<string, string>>({});
  const [images, setImages] = useState<File[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestedArticle[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [emergencyNotice, setEmergencyNotice] = useState<{
    emergencyType?: string | null;
    crisisHelplines?: CrisisHelplines;
    complaintPath?: string;
  } | null>(null);

  useEffect(() => {
    void Promise.all([
      api<{ issueTypes: IssueType[] }>('/issue-types'),
      api<{ blocks: CampusBlock[] }>('/blocks'),
    ]).then(([tRes, bRes]) => {
      setIssueTypes(tRes.issueTypes);
      setBlocks(bRes.blocks);
      const preCategory = searchParams.get('category');
      const matched = preCategory ? tRes.issueTypes.find(t => t.name === preCategory) : null;
      if (matched) setSelectedTypeId(matched._id);
      else if (tRes.issueTypes[0]) setSelectedTypeId(tRes.issueTypes[0]._id);
    });
  }, []);

  const selectedType = issueTypes.find(t => t._id === selectedTypeId) || null;
  const selectedBlock = blocks.find(b => b._id === blockId) || null;

  // Solution-before-ticket: live KB search while typing
  useEffect(() => {
    const q = `${title} ${description}`.trim();
    if (q.length < 4 && !selectedTypeId) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (q.length >= 3) params.set('q', q.slice(0, 200));
      if (selectedTypeId) params.set('issueTypeId', selectedTypeId);
      void api<{ articles: SuggestedArticle[] }>(`/knowledge/suggest?${params.toString()}`)
        .then(res => setSuggestions(res.articles))
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [title, description, selectedTypeId]);

  async function markSelfResolved(articleId: string) {
    await api('/knowledge/self-resolved', {
      method: 'POST',
      body: JSON.stringify({ articleId, issueTypeId: selectedTypeId || null, queryText: title.slice(0, 200) }),
    });
    toast('Glad that solved your issue! Recorded as self-resolved.');
    navigate(`/${(user?.role || 'student').toLowerCase()}/dashboard`);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('clientRequestId', crypto.randomUUID());
      fd.append('title', title.trim());
      fd.append('description', description.trim());
      if (selectedTypeId) fd.append('issueTypeId', selectedTypeId);
      if (selectedType) fd.append('category', selectedType.name);
      fd.append('extraFields', JSON.stringify(extraFields));
      fd.append('location', JSON.stringify({
        blockId: blockId || null,
        blockName: selectedBlock?.name || '',
        floor,
        roomOrArea,
        landmark,
      }));
      images.slice(0, 3).forEach(file => fd.append('images', file));

      const res = await api<{
        complaint: Complaint;
        emergency?: { isEmergency: boolean; emergencyType?: string | null; crisisHelplines?: CrisisHelplines };
      }>('/complaints', { method: 'POST', body: fd });
      const roleBase = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? 'faculty' : 'student';
      const targetPath = `/${roleBase}/complaints/${res.complaint.complaintId}`;
      if (res.emergency?.isEmergency) {
        setEmergencyNotice({
          emergencyType: res.emergency.emergencyType,
          crisisHelplines: res.emergency.crisisHelplines,
          complaintPath: targetPath,
        });
        toast(`Emergency report ${res.complaint.complaintId} escalated immediately.`);
        return;
      }
      toast(`Issue ${res.complaint.complaintId} submitted!`);
      navigate(targetPath);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const grouped = issueTypes.reduce<Record<string, IssueType[]>>((acc, t) => {
    (acc[t.group] ||= []).push(t);
    return acc;
  }, {});

  return (
    <div style={{ maxWidth: '880px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div>
        <h1>Report a Campus Issue or Request</h1>
        <p className="muted">
          {user?.role === 'STUDENT'
            ? 'Your issue goes to your assigned mentor first (confidential issues go directly to the designated authority).'
            : 'Faculty issues route directly to the responsible department or Department Head.'}
        </p>
      </div>

      {(emergencyNotice || selectedType?.name === 'Emergency / Crisis') && (
        <CrisisBanner
          emergencyType={emergencyNotice?.emergencyType}
          helplines={emergencyNotice?.crisisHelplines}
          submittedComplaintPath={emergencyNotice?.complaintPath}
        />
      )}

      {suggestions.length > 0 && (
        <section className="panel" style={{ padding: '1rem', borderColor: '#0d9488', background: '#f0fdfa' }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#0f766e' }}>
            <BookOpen size={17} /> Did one of these Knowledge Base guides solve your problem?
          </strong>
          <div style={{ display: 'grid', gap: '0.6rem', marginTop: '0.65rem' }}>
            {suggestions.map(a => (
              <div key={a._id} style={{ background: '#fff', padding: '0.75rem', borderRadius: '8px', border: '1px solid #ccfbf1' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <strong>{a.title}</strong>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <Link to={`/help?article=${a._id}`} className="btn btn-secondary btn-small">Read Guide</Link>
                    <button type="button" className="btn btn-primary btn-small" onClick={() => void markSelfResolved(a._id)}>
                      <CheckCircle2 size={14} /> Yes, solved!
                    </button>
                  </div>
                </div>
                <p className="muted" style={{ fontSize: '0.84rem', marginTop: '0.3rem' }}>{a.body.slice(0, 160)}…</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <form onSubmit={submit} className="panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div className="form-field">
          <label htmlFor="issue-type">Issue Type / Request Category</label>
          <select id="issue-type" value={selectedTypeId} onChange={e => { setSelectedTypeId(e.target.value); setExtraFields({}); }} required>
            {Object.entries(grouped).map(([grp, list]) => (
              <optgroup key={grp} label={grp}>
                {list.map(t => <option key={t._id} value={t._id}>{t.name}</option>)}
              </optgroup>
            ))}
          </select>
        </div>

        {selectedType?.isConfidential && (
          <div className="registration-note" style={{ background: '#fef2f2', borderColor: '#fecaca', color: '#991b1b' }}>
            <ShieldAlert size={18} />
            <p><strong>Confidential:</strong> This submission is hidden from the campus feed and visible only to you, the designated authority, and Administration.</p>
          </div>
        )}

        {selectedType && selectedType.quickFixChecklist.length > 0 && (
          <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <strong style={{ fontSize: '0.9rem' }}>Quick-Fix Checklist (try before submitting):</strong>
            <ul style={{ margin: '0.4rem 0 0 1.2rem', fontSize: '0.87rem' }}>
              {selectedType.quickFixChecklist.map((step, i) => <li key={i}>{step}</li>)}
            </ul>
          </div>
        )}

        <div className="form-field">
          <label htmlFor="title">Title</label>
          <input id="title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Short summary (e.g., AC not cooling in Room A-204)" minLength={5} maxLength={140} required />
        </div>

        <div className="form-field">
          <label htmlFor="description">Description</label>
          <textarea id="description" rows={4} value={description} onChange={e => setDescription(e.target.value)} placeholder="Provide details, error messages, or when the issue started..." minLength={15} maxLength={5000} required />
        </div>

        {selectedType && selectedType.extraFields.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
            {selectedType.extraFields.map(field => (
              <div key={field.key} className="form-field">
                <label htmlFor={`ef-${field.key}`}>{field.label}{field.required ? ' *' : ''}</label>
                {field.type === 'select' ? (
                  <select id={`ef-${field.key}`} value={extraFields[field.key] || ''} onChange={e => setExtraFields({ ...extraFields, [field.key]: e.target.value })} required={field.required}>
                    <option value="">Select…</option>
                    {(field.options || []).map(opt => <option key={opt} value={opt}>{opt}</option>)}
                  </select>
                ) : (
                  <input
                    id={`ef-${field.key}`}
                    value={extraFields[field.key] || ''}
                    onChange={e => setExtraFields({ ...extraFields, [field.key]: e.target.value })}
                    placeholder={field.placeholder || ''}
                    required={field.required}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        <fieldset style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.85rem' }}>
          <legend style={{ padding: '0 0.4rem', fontWeight: 600, fontSize: '0.9rem' }}>
            Campus Location {selectedType?.locationRequired ? '(Required)' : '(Optional for online/ERP/ID requests)'}
          </legend>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.65rem' }}>
            <select value={blockId} onChange={e => { setBlockId(e.target.value); setFloor(''); }} required={!!selectedType?.locationRequired}>
              <option value="">Select Block / Building</option>
              {blocks.map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
            <select value={floor} onChange={e => setFloor(e.target.value)}>
              <option value="">Floor (optional)</option>
              {(selectedBlock?.floors || ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor']).map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <input value={roomOrArea} onChange={e => setRoomOrArea(e.target.value)} placeholder="Room / Lab / Area" />
            <input value={landmark} onChange={e => setLandmark(e.target.value)} placeholder="Nearby landmark (optional)" />
          </div>
        </fieldset>

        <div className="form-field">
          <label htmlFor="evidence">Photos / Attachments (up to 3 images)</label>
          <input id="evidence" type="file" accept="image/*" multiple onChange={e => setImages(Array.from(e.target.files || []))} />
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? <><Loader2 size={17} className="spin" /> Submitting…</> : <><Send size={17} /> Submit Issue</>}
        </button>
      </form>
    </div>
  );
}
