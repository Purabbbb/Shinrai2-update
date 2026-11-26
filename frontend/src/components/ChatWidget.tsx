import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ExternalLink, Loader2, MessageSquareText, Send, Sparkles, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { universityConfig } from '../universityConfig';

interface Citation {
  title: string;
  sourceType: string;
  updatedAt?: string | null;
}

interface WidgetMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  found?: boolean;
  suggestedIssueType?: string | null;
}

export function ChatWidget() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<WidgetMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Hi! I'm the ${universityConfig.shortName} Campus Assistant. Ask me about Wi-Fi, ERP login, ID cards, hostel rules, fee receipts, or campus offices.`,
      found: true,
    },
  ]);

  if (!user) return null;

  const reportBase = user.role === 'FACULTY' || user.role === 'MENTOR' ? '/faculty/report' : '/student/report';

  async function ask(event: FormEvent) {
    event.preventDefault();
    const q = input.trim();
    if (!q || busy) return;
    setInput('');
    const userMsg: WidgetMessage = { id: `u-${Date.now()}`, role: 'user', content: q };
    setMessages(prev => [...prev, userMsg]);
    setBusy(true);
    try {
      const res = await api<{ sessionId: string; message: WidgetMessage }>('/chat/ask', {
        method: 'POST',
        body: JSON.stringify({ question: q, ...(sessionId ? { sessionId } : {}) }),
      });
      setSessionId(res.sessionId);
      setMessages(prev => [...prev, res.message]);
    } catch (err) {
      setMessages(prev => [
        ...prev,
        { id: `err-${Date.now()}`, role: 'assistant', content: (err as Error).message || 'Could not reach the assistant.', found: false },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function handoffToTicket(msg: WidgetMessage) {
    const lastUser = [...messages].reverse().find(m => m.role === 'user')?.content || '';
    setOpen(false);
    navigate(`${reportBase}?title=${encodeURIComponent(lastUser.slice(0, 120))}&category=${encodeURIComponent(msg.suggestedIssueType || '')}`);
  }

  return (
    <div style={{ position: 'fixed', bottom: '1.25rem', right: '1.25rem', zIndex: 90 }}>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn btn-primary"
          aria-label="Open Campus Assistant"
          style={{ borderRadius: '999px', boxShadow: '0 10px 28px rgba(15, 23, 42, 0.22)', padding: '0.75rem 1.1rem' }}
        >
          <MessageSquareText size={18} />
          <span>Ask {universityConfig.shortName}</span>
        </button>
      ) : (
        <div
          role="dialog"
          aria-label="Campus Assistant Chat"
          style={{
            width: 'min(370px, calc(100vw - 2rem))',
            height: 'min(520px, calc(100vh - 5rem))',
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 20px 45px rgba(15, 23, 42, 0.22)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div style={{ background: universityConfig.themePrimaryColor, color: '#fff', padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Sparkles size={17} />
              <strong style={{ fontSize: '0.95rem' }}>{universityConfig.shortName} Assistant</strong>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Link to="/chat" onClick={() => setOpen(false)} style={{ color: '#fff', opacity: 0.9 }} title="Open full chat">
                <ExternalLink size={16} />
              </Link>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" style={{ background: 'transparent', border: 0, color: '#fff', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', background: '#f8fafc' }}>
            {messages.map(msg => (
              <div
                key={msg.id}
                style={{
                  alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '88%',
                  background: msg.role === 'user' ? universityConfig.themePrimaryColor : '#ffffff',
                  color: msg.role === 'user' ? '#ffffff' : '#0f172a',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '12px',
                  border: msg.role === 'user' ? 'none' : '1px solid #e2e8f0',
                  fontSize: '0.875rem',
                  lineHeight: 1.45,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {msg.content}
                {msg.citations && msg.citations.length > 0 && (
                  <div style={{ marginTop: '0.5rem', paddingTop: '0.45rem', borderTop: '1px solid #e2e8f0', fontSize: '0.75rem', color: '#475569' }}>
                    <strong>Sources:</strong>
                    {msg.citations.map((c, idx) => (
                      <div key={idx}>• {c.title}</div>
                    ))}
                  </div>
                )}
                {msg.role === 'assistant' && msg.id !== 'welcome' && (
                  <div style={{ marginTop: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => handoffToTicket(msg)}
                      style={{
                        background: 'transparent',
                        border: '1px solid #cbd5e1',
                        borderRadius: '6px',
                        padding: '0.25rem 0.5rem',
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        color: '#0f766e',
                        fontWeight: 600,
                      }}
                    >
                      This didn’t help — Raise a ticket
                    </button>
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', color: '#64748b' }}>
                <Loader2 size={14} className="spin" /> Searching Knowledge Base…
              </div>
            )}
          </div>

          <form onSubmit={ask} style={{ padding: '0.65rem', borderTop: '1px solid #e2e8f0', display: 'flex', gap: '0.5rem', background: '#fff' }}>
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Ask in English or Hinglish..."
              maxLength={1000}
              style={{ flex: 1, padding: '0.5rem 0.7rem', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.875rem' }}
            />
            <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()} style={{ padding: '0.5rem 0.75rem' }}>
              <Send size={16} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
