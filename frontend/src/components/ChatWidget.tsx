import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ExternalLink, Loader2, MessageSquareText, Send, Sparkles, X } from 'lucide-react';
import { CrisisBanner, type CrisisHelplines } from './CrisisBanner';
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
  isEmergency?: boolean;
  emergencyType?: string | null;
  crisisHelplines?: CrisisHelplines;
}

export function ChatWidget() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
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

  if (!user || location.pathname.startsWith('/chat')) return null;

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
    <div className="mru-chat-launcher">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mru-chat-trigger"
          aria-label="Open Campus Assistant"
        >
          <span className="mru-chat-trigger-badge">
            <MessageSquareText size={16} />
          </span>
          <span>Ask {universityConfig.shortName}</span>
        </button>
      ) : (
        <div role="dialog" aria-label="Campus Assistant Chat" className="mru-chat-dialog">
          <div className="mru-chat-header">
            <div className="mru-chat-header-title">
              <Sparkles size={16} />
              <div>
                <strong>{universityConfig.shortName} Campus Assistant</strong>
                <span>Knowledge Base &amp; Support</span>
              </div>
            </div>
            <div className="mru-chat-header-actions">
              <Link to="/chat" onClick={() => setOpen(false)} title="Open full assistant" aria-label="Open full assistant">
                <ExternalLink size={15} />
              </Link>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant">
                <X size={17} />
              </button>
            </div>
          </div>

          <div className="mru-chat-messages">
            {messages.map(msg => (
              <div key={msg.id} className={`mru-chat-bubble ${msg.role === 'user' ? 'is-user' : 'is-assistant'}`}>
                {msg.isEmergency ? (
                  <CrisisBanner
                    compact
                    emergencyType={msg.emergencyType}
                    helplines={msg.crisisHelplines}
                    onRaiseTicket={() => handoffToTicket(msg)}
                  />
                ) : (
                  <>
                    <div>{msg.content}</div>
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mru-chat-citations">
                        <strong>Sources</strong>
                        {msg.citations.map((c, idx) => (
                          <div key={idx}>• {c.title}</div>
                        ))}
                      </div>
                    )}
                    {msg.role === 'assistant' && msg.id !== 'welcome' && (
                      <button type="button" className="mru-chat-handoff" onClick={() => handoffToTicket(msg)}>
                        Raise a ticket instead
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
            {busy && (
              <div className="mru-chat-loading">
                <Loader2 size={14} className="spin" /> Searching Knowledge Base…
              </div>
            )}
          </div>

          <form onSubmit={ask} className="mru-chat-form">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Ask in English or Hinglish…"
              maxLength={1000}
            />
            <button type="submit" className="mru-chat-send" disabled={busy || !input.trim()} aria-label="Send message">
              <Send size={15} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
