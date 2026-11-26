import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, Plus, Search, ThumbsDown, ThumbsUp, Upload } from 'lucide-react';
import { useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { formatDate } from '../types/complaints';

interface Article {
  _id: string;
  title: string;
  body: string;
  tags: string[];
  issueGroup: string;
  audience: string;
  source: string;
  helpfulCount: number;
  notHelpfulCount: number;
  updatedAt: string;
  isSample?: boolean;
}

export default function HelpCenter() {
  const { user } = useAuth();
  const toast = useToast();
  const [articles, setArticles] = useState<Article[]>([]);
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const [selected, setSelected] = useState<Article | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newGroup, setNewGroup] = useState('General');
  const [newAudience, setNewAudience] = useState<'BOTH' | 'STUDENT' | 'FACULTY'>('BOTH');
  const [newBody, setNewBody] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const canEdit = user && ['ADMIN', 'STAFF'].includes(user.role);

  async function load() {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (group) params.set('group', group);
    const data = await api<{ articles: Article[] }>(`/knowledge/articles?${params.toString()}`);
    setArticles(data.articles);
  }

  useEffect(() => { void load(); }, [group]);

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    await load();
  }

  async function vote(id: string, helpful: boolean) {
    const res = await api<{ helpfulCount: number; notHelpfulCount: number }>(`/knowledge/articles/${id}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ helpful }),
    });
    setArticles(prev => prev.map(a => a._id === id ? { ...a, ...res } : a));
    if (selected?._id === id) setSelected({ ...selected, ...res });
    toast('Thanks for your feedback!');
  }

  async function createArticle(e: FormEvent) {
    e.preventDefault();
    await api('/knowledge/articles', {
      method: 'POST',
      body: JSON.stringify({ title: newTitle, body: newBody, issueGroup: newGroup, audience: newAudience, status: 'PUBLISHED' }),
    });
    toast('Knowledge article published.');
    setShowCreate(false);
    setNewTitle('');
    setNewBody('');
    await load();
  }

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    if (!uploadFile) return;
    const fd = new FormData();
    fd.append('file', uploadFile);
    fd.append('title', uploadFile.name.replace(/\.[^.]+$/, ''));
    fd.append('audience', newAudience);
    fd.append('issueGroup', newGroup);
    await api('/knowledge/upload', { method: 'POST', body: fd });
    toast('Document parsed and indexed for Knowledge Base & RAG.');
    setUploadFile(null);
    await load();
  }

  const groups = [...new Set(articles.map(a => a.issueGroup))];

  return (
    <main className="portal-content" id="main-content" style={{ maxWidth: '1100px', margin: '0 auto', padding: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
        <div>
          <Link to={`/${(user?.role || 'student').toLowerCase()}/dashboard`} className="text-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <ArrowLeft size={16} /> Back to workspace
          </Link>
          <h1 style={{ marginTop: '0.35rem' }}>University Help Center</h1>
          <p className="muted">Find step-by-step solutions before raising a ticket.</p>
        </div>
        {canEdit && (
          <button type="button" className="btn btn-primary" onClick={() => setShowCreate(!showCreate)}>
            <Plus size={16} /> {showCreate ? 'Close editor' : 'Add article / document'}
          </button>
        )}
      </div>

      {showCreate && canEdit && (
        <div className="panel" style={{ padding: '1rem', marginBottom: '1rem', display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
          <form onSubmit={createArticle} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <h3>Write Knowledge Article</h3>
            <input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Article title" required />
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input value={newGroup} onChange={e => setNewGroup(e.target.value)} placeholder="Group (e.g. ERP & Academic Systems)" />
              <select value={newAudience} onChange={e => setNewAudience(e.target.value as any)}>
                <option value="BOTH">All University Users</option>
                <option value="STUDENT">Students Only</option>
                <option value="FACULTY">Faculty Only</option>
              </select>
            </div>
            <textarea rows={5} value={newBody} onChange={e => setNewBody(e.target.value)} placeholder="Markdown solution steps..." required />
            <button type="submit" className="btn btn-primary">Publish Article</button>
          </form>

          <form onSubmit={handleUpload} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <h3>Upload Handbook / Policy Document</h3>
            <p className="muted" style={{ fontSize: '0.85rem' }}>Supports .txt, .md, .pdf, and .docx. Automatically chunked for the Campus Assistant.</p>
            <input type="file" accept=".txt,.md,.pdf,.docx" onChange={e => setUploadFile(e.target.files?.[0] || null)} required />
            <button type="submit" className="btn btn-secondary" disabled={!uploadFile}><Upload size={16} /> Upload &amp; Index</button>
          </form>
        </div>
      )}

      <form onSubmit={handleSearch} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search guides (Wi-Fi, ERP, ID card, hostel, bonafide)..." style={{ flex: 1, minWidth: '220px' }} />
        <select value={group} onChange={e => setGroup(e.target.value)}>
          <option value="">All Categories</option>
          {groups.map(g => <option key={g} value={g}>{g}</option>)}
        </select>
        <button type="submit" className="btn btn-primary"><Search size={16} /> Search</button>
      </form>

      <div style={{ display: 'grid', gridTemplateColumns: selected ? '1fr 1.2fr' : '1fr', gap: '1rem', alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: '0.75rem' }}>
          {articles.map(a => (
            <button key={a._id} type="button" onClick={() => setSelected(a)} className="panel" style={{ textAlign: 'left', padding: '1rem', cursor: 'pointer', borderColor: selected?._id === a._id ? '#0d9488' : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.25rem' }}>
                <span className="eyebrow muted">{a.issueGroup}</span>
                <span className="muted" style={{ fontSize: '0.78rem' }}>{a.helpfulCount} helpful</span>
              </div>
              <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><BookOpen size={16} /> {a.title}</strong>
              <p className="muted" style={{ fontSize: '0.85rem', marginTop: '0.35rem' }}>{a.body.slice(0, 140)}…</p>
            </button>
          ))}
        </div>

        {selected && (
          <article className="panel" style={{ padding: '1.25rem', position: 'sticky', top: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span className="eyebrow">{selected.issueGroup} · {selected.audience}</span>
              <span className="muted" style={{ fontSize: '0.8rem' }}>Updated {formatDate(selected.updatedAt)}</span>
            </div>
            <h2>{selected.title}</h2>
            <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, margin: '1rem 0' }}>{selected.body}</div>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem' }}>
              <span className="muted" style={{ fontSize: '0.85rem' }}>Was this helpful?</span>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => void vote(selected._id, true)}>
                <ThumbsUp size={14} /> Yes ({selected.helpfulCount})
              </button>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => void vote(selected._id, false)}>
                <ThumbsDown size={14} /> No ({selected.notHelpfulCount})
              </button>
            </div>
          </article>
        )}
      </div>
    </main>
  );
}
