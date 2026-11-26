import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, MessageSquareText, Send, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { formatDate } from '../types/complaints';
import { universityConfig } from '../universityConfig';

interface ChatMessage {
  _id?: string;
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: { articleId?: string | null; title: string; sourceType: string; updatedAt?: string | null }[];
  found?: boolean;
  suggestedIssueType?: string | null;
  feedback?: 'UP' | 'DOWN' | null;
  createdAt: string;
}

interface ChatSessionItem {
  _id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: string;
}

export default function HelpChat() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function loadSessions() {
    try {
      const data = await api<{ sessions: ChatSessionItem[] }>('/chat/sessions');
      setSessions(data.sessions);
      if (!activeId && data.sessions[0]) setActiveId(data.sessions[0]._id);
    } catch { /* ignore */ }
  }

  useEffect(() => { void loadSessions(); }, []);

  const activeSession = sessions.find(s => s._id === activeId) || null;
  const reportBase = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty/report' : '/student/report';

  async function ask(event: FormEvent) {
    event.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    setQuestion('');
    setBusy(true);
    setError('');
    try {
      const res = await api<{ sessionId: string; message: ChatMessage }>('/chat/ask', {
        method: 'POST',
        body: JSON.stringify({ question: q, ...(activeId ? { sessionId: activeId } : {}) }),
      });
      setActiveId(res.sessionId);
      await loadSessions();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendFeedback(sessionId: string, messageId: string, feedback: 'UP' | 'DOWN') {
    await api(`/chat/sessions/${sessionId}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ messageId, feedback }),
    });
    await loadSessions();
  }

  async function deleteSession(id: string) {
    await api(`/chat/sessions/${id}`, { method: 'DELETE' });
    if (activeId === id) setActiveId(null);
    await loadSessions();
  }

  return (
    <main className="portal-content" id="main-content" style={{ maxWidth: '1100px', margin: '0 auto', padding: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <Link to={`/${(user?.role || 'student').toLowerCase()}/dashboard`} className="text-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <ArrowLeft size={16} /> Back to workspace
          </Link>
          <h1 style={{ marginTop: '0.35rem' }}>{universityConfig.shortName} Campus Assistant</h1>
          <p className="muted">Answers grounded strictly in the university Knowledge Base, handbooks, and department directory.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setActiveId(null)}>+ New chat</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) 1fr', gap: '1rem', alignItems: 'start' }}>
        <aside className="panel" style={{ padding: '0.75rem' }}>
          <strong style={{ display: 'block', marginBottom: '0.5rem' }}>Recent Conversations</strong>
          {sessions.length === 0 ? <p className="muted" style={{ fontSize: '0.85rem' }}>No saved chats yet.</p> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {sessions.map(s => (
                <div key={s._id} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem', borderRadius: '8px', background: s._id === activeId ? '#f0fdfa' : 'transparent' }}>
                  <button type="button" onClick={() => setActiveId(s._id)} style={{ flex: 1, textAlign: 'left', background: 'transparent', border: 0, cursor: 'pointer', fontSize: '0.85rem', fontWeight: s._id === activeId ? 600 : 400 }}>
                    {s.title}
                  </button>
                  <button type="button" onClick={() => void deleteSession(s._id)} aria-label="Delete chat" style={{ background: 'transparent', border: 0, cursor: 'pointer', color: '#94a3b8' }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        <section className="panel" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', minHeight: '480px' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.85rem', marginBottom: '1rem' }}>
            {!activeSession && (
              <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>
                <MessageSquareText size={36} style={{ margin: '0 auto 0.75rem', color: '#0d9488' }} />
                <h3>Ask anything about {universityConfig.name}</h3>
                <p>Try: “How do I reset my ERP password?”, “Wi-Fi nahi chal raha”, or “What is the lost ID card procedure?”</p>
              </div>
            )}
            {activeSession?.messages.map((msg, idx) => {
              const msgId = msg._id || msg.id || String(idx);
              const lastUser = activeSession.messages.slice(0, idx).reverse().find(m => m.role === 'user')?.content || '';
              return (
                <div key={msgId} style={{
                  alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '85%',
                  padding: '0.85rem 1rem',
                  borderRadius: '12px',
                  background: msg.role === 'user' ? '#0d9488' : '#f8fafc',
                  color: msg.role === 'user' ? '#fff' : '#0f172a',
                  border: msg.role === 'user' ? 'none' : '1px solid #e2e8f0',
                  whiteSpace: 'pre-wrap',
                }}>
                  <div>{msg.content}</div>
                  {msg.citations && msg.citations.length > 0 && (
                    <div style={{ marginTop: '0.65rem', paddingTop: '0.5rem', borderTop: '1px solid #e2e8f0', fontSize: '0.8rem', color: '#475569' }}>
                      <strong>Citations:</strong>
                      {msg.citations.map((c, i) => (
                        <div key={i}>
                          • {c.articleId ? <Link to={`/help?article=${c.articleId}`} className="text-link">{c.title}</Link> : c.title}
                          {c.updatedAt ? ` (Updated ${formatDate(c.updatedAt)})` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                  {msg.role === 'assistant' && (
                    <div style={{ marginTop: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => navigate(`${reportBase}?title=${encodeURIComponent(lastUser.slice(0, 120))}&category=${encodeURIComponent(msg.suggestedIssueType || '')}`)}>
                        This didn’t help, report it
                      </button>
                      {msg._id && (
                        <>
                          <button type="button" className="icon-btn" aria-label="Helpful" onClick={() => void sendFeedback(activeSession._id, msg._id!, 'UP')} style={{ color: msg.feedback === 'UP' ? '#0d9488' : '#64748b' }}>
                            <ThumbsUp size={15} />
                          </button>
                          <button type="button" className="icon-btn" aria-label="Not helpful" onClick={() => void sendFeedback(activeSession._id, msg._id!, 'DOWN')} style={{ color: msg.feedback === 'DOWN' ? '#dc2626' : '#64748b' }}>
                            <ThumbsDown size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {busy && <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#64748b' }}><Loader2 size={16} className="spin" /> Generating grounded answer…</div>}
          </div>

          {error && <div className="form-error">{error}</div>}
          <form onSubmit={ask} style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              value={question}
              onChange={e => setQuestion(e.target.value)}
              placeholder="Ask a university question (English or Hinglish)..."
              maxLength={1000}
              style={{ flex: 1, padding: '0.65rem 0.85rem', border: '1px solid #cbd5e1', borderRadius: '8px' }}
            />
            <button type="submit" className="btn btn-primary" disabled={busy || !question.trim()}>
              <Send size={16} /> Ask
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
