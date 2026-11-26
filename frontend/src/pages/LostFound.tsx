import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, PackageSearch, Plus, ShieldCheck } from 'lucide-react';
import { useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { formatDate, type CampusBlock } from '../types/complaints';

const CATEGORIES = ['ID_CARD', 'WALLET', 'PHONE', 'KEYS', 'BOTTLE', 'BOOKS', 'BAG', 'ELECTRONICS', 'OTHER'] as const;

interface LFItem {
  id: string;
  kind: 'LOST' | 'FOUND';
  title: string;
  category: string;
  description: string;
  photoUrl: string | null;
  blockName: string;
  placeDetail: string;
  itemDate: string;
  depositedAtSecurity: boolean;
  depositLocation: string;
  status: string;
  isOwner: boolean;
  matchedItems: { _id: string; kind: string; title: string; blockName: string }[];
  claims: { _id: string; claimantName: string; proofDetails: string; status: string }[];
}

export default function LostFound() {
  const { user } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<LFItem[]>([]);
  const [blocks, setBlocks] = useState<CampusBlock[]>([]);
  const [kindFilter, setKindFilter] = useState<'' | 'LOST' | 'FOUND'>('');
  const [catFilter, setCatFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({ kind: 'LOST' as 'LOST' | 'FOUND', title: '', category: 'ID_CARD', description: '', blockId: '', placeDetail: '', depositedAtSecurity: false, depositLocation: '' });
  const [photo, setPhoto] = useState<File | null>(null);
  const [claimTarget, setClaimTarget] = useState<string | null>(null);
  const [proof, setProof] = useState('');

  async function load() {
    const params = new URLSearchParams();
    if (kindFilter) params.set('kind', kindFilter);
    if (catFilter) params.set('category', catFilter);
    if (search.trim()) params.set('search', search.trim());
    const [lfRes, blkRes] = await Promise.all([
      api<{ items: LFItem[] }>(`/lost-found?${params.toString()}`),
      api<{ blocks: CampusBlock[] }>('/blocks'),
    ]);
    setItems(lfRes.items);
    setBlocks(blkRes.blocks);
  }

  useEffect(() => { void load(); }, [kindFilter, catFilter]);

  async function submitPost(e: FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, String(v)));
    if (photo) fd.append('photo', photo);
    const res = await api<{ matchedCount: number }>('/lost-found', { method: 'POST', body: fd });
    toast(res.matchedCount ? `Posted! Found ${res.matchedCount} probable match(es).` : 'Lost & Found post published.');
    setShowForm(false);
    setForm({ kind: 'LOST', title: '', category: 'ID_CARD', description: '', blockId: '', placeDetail: '', depositedAtSecurity: false, depositLocation: '' });
    setPhoto(null);
    await load();
  }

  async function submitClaim(id: string) {
    await api(`/lost-found/${id}/claim`, { method: 'POST', body: JSON.stringify({ proofDetails: proof }) });
    toast('Claim submitted! The finder or Security Office will verify your proof.');
    setClaimTarget(null);
    setProof('');
    await load();
  }

  async function verifyClaim(itemId: string, claimId: string, decision: 'APPROVE' | 'REJECT') {
    await api(`/lost-found/${itemId}/verify-claim`, { method: 'POST', body: JSON.stringify({ claimId, decision }) });
    toast(decision === 'APPROVE' ? 'Item marked RETURNED!' : 'Claim declined.');
    await load();
  }

  const reportBase = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty/report' : '/student/report';

  return (
    <main className="portal-content" id="main-content" style={{ maxWidth: '1100px', margin: '0 auto', padding: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
        <div>
          <Link to={`/${(user?.role || 'student').toLowerCase()}/dashboard`} className="text-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <ArrowLeft size={16} /> Back to workspace
          </Link>
          <h1 style={{ marginTop: '0.35rem' }}>Campus Lost &amp; Found</h1>
          <p className="muted">In-app contact only — personal phone numbers are never published.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link to={`${reportBase}?category=${encodeURIComponent('ID Card Lost / Damaged / Reissue')}`} className="btn btn-secondary">
            Lost ID Card? Request Reissue
          </Link>
          <button type="button" className="btn btn-primary" onClick={() => setShowForm(!showForm)}>
            <Plus size={16} /> {showForm ? 'Cancel' : 'Post Lost / Found Item'}
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={submitPost} className="panel" style={{ padding: '1rem', marginBottom: '1rem', display: 'grid', gap: '0.75rem' }}>
          <h3>Post a Lost or Found Item</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.65rem' }}>
            <select value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value as 'LOST' | 'FOUND' })}>
              <option value="LOST">I Lost Something</option>
              <option value="FOUND">I Found Something</option>
            </select>
            <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map(c => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
            </select>
            <select value={form.blockId} onChange={e => setForm({ ...form, blockId: e.target.value })}>
              <option value="">Select Campus Block</option>
              {blocks.map(b => <option key={b._id} value={b._id}>{b.name}</option>)}
            </select>
          </div>
          <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Item title (e.g., Blue HP Laptop Charger / University ID Card)" required />
          <input value={form.placeDetail} onChange={e => setForm({ ...form, placeDetail: e.target.value })} placeholder="Specific spot (e.g., 2nd floor reading room)" />
          <textarea rows={3} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Describe color, brand, or non-sensitive identifying details..." required />
          {form.kind === 'FOUND' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input type="checkbox" checked={form.depositedAtSecurity} onChange={e => setForm({ ...form, depositedAtSecurity: e.target.checked })} />
              Deposited at Security Office / Help Desk
            </label>
          )}
          <input type="file" accept="image/*" onChange={e => setPhoto(e.target.files?.[0] || null)} />
          <button type="submit" className="btn btn-primary">Publish Post</button>
        </form>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <select value={kindFilter} onChange={e => setKindFilter(e.target.value as any)}>
          <option value="">All (Lost &amp; Found)</option>
          <option value="LOST">Lost Items</option>
          <option value="FOUND">Found Items</option>
        </select>
        <select value={catFilter} onChange={e => setCatFilter(e.target.value)}>
          <option value="">All Categories</option>
          {CATEGORIES.map(c => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
        </select>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search items..." />
        <button type="button" className="btn btn-secondary" onClick={() => void load()}>Filter</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
        {items.map(item => (
          <div key={item.id} className="panel" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="eyebrow" style={{ color: item.kind === 'LOST' ? '#b91c1c' : '#0f766e' }}>{item.kind} · {item.category.replace('_', ' ')}</span>
              <span className="phase-badge"><span />{item.status}</span>
            </div>
            <strong style={{ fontSize: '1.05rem' }}>{item.title}</strong>
            <p className="muted" style={{ fontSize: '0.85rem' }}>{item.blockName}{item.placeDetail ? ` · ${item.placeDetail}` : ''} · {formatDate(item.itemDate)}</p>
            <p style={{ fontSize: '0.9rem' }}>{item.description}</p>
            {item.photoUrl && <img src={item.photoUrl} alt={item.title} style={{ width: '100%', maxHeight: '180px', objectFit: 'cover', borderRadius: '8px' }} />}
            {item.depositedAtSecurity && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', color: '#0f766e', fontWeight: 600 }}>
                <ShieldCheck size={15} /> Deposited at Security Office {item.depositLocation ? `(${item.depositLocation})` : ''}
              </div>
            )}
            {item.matchedItems && item.matchedItems.length > 0 && (
              <div style={{ background: '#f0fdfa', padding: '0.5rem', borderRadius: '8px', fontSize: '0.82rem' }}>
                <PackageSearch size={14} /> <strong>{item.matchedItems.length} Probable Match(es):</strong>{' '}
                {item.matchedItems.map(m => `${m.kind}: ${m.title}`).join(', ')}
              </div>
            )}
            {!item.isOwner && !['RETURNED', 'CLOSED'].includes(item.status) && (
              claimTarget === item.id ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.35rem' }}>
                  <input value={proof} onChange={e => setProof(e.target.value)} placeholder="Describe hidden marking / proof of ownership..." />
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button type="button" className="btn btn-primary btn-small" onClick={() => void submitClaim(item.id)}>Submit Claim</button>
                    <button type="button" className="btn btn-secondary btn-small" onClick={() => setClaimTarget(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-secondary btn-small" onClick={() => setClaimTarget(item.id)}>Claim This Item</button>
              )
            )}
            {item.claims && item.claims.length > 0 && (item.isOwner || ['ADMIN', 'STAFF'].includes(user?.role || '')) && (
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.5rem', marginTop: '0.25rem', fontSize: '0.82rem' }}>
                <strong>Claims:</strong>
                {item.claims.map(c => (
                  <div key={c._id} style={{ marginTop: '0.35rem' }}>
                    <div>{c.claimantName}: “{c.proofDetails}” ({c.status})</div>
                    {c.status === 'PENDING' && (
                      <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.25rem' }}>
                        <button type="button" className="btn btn-primary btn-small" onClick={() => void verifyClaim(item.id, c._id, 'APPROVE')}><CheckCircle2 size={13} /> Verify &amp; Return</button>
                        <button type="button" className="btn btn-secondary btn-small" onClick={() => void verifyClaim(item.id, c._id, 'REJECT')}>Decline</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
