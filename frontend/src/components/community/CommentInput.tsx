import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Send, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { api } from '../../services/api';
import type { PublicComment } from '../../types/community';
import { CommunityError } from './Common';
export function CommentInput({ reportId, replyTo, clearReply, sent }: { reportId: string; replyTo: PublicComment | null; clearReply: () => void; sent: () => void }) {
  const { user } = useAuth(); const location = useLocation(); const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const textarea = useRef<HTMLTextAreaElement>(null); const request = useRef({ key: '', id: '' }); const inFlight = useRef(false);
  useEffect(() => { if (replyTo) textarea.current?.focus(); }, [replyTo]);
  useEffect(() => { if (textarea.current) { textarea.current.style.height = 'auto'; textarea.current.style.height = `${Math.min(120, textarea.current.scrollHeight)}px`; } }, [text]);
  useEffect(() => { const viewport = window.visualViewport; const update = () => { const inset = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0; document.documentElement.style.setProperty('--cm-keyboard', `${inset}px`); document.body.classList.toggle('cm-keyboard-open', inset > 120); }; viewport?.addEventListener('resize', update); viewport?.addEventListener('scroll', update); update(); return () => { viewport?.removeEventListener('resize', update); viewport?.removeEventListener('scroll', update); document.body.classList.remove('cm-keyboard-open'); document.documentElement.style.removeProperty('--cm-keyboard'); }; }, []);
  async function send() { if (!text.trim() || inFlight.current) return; const key = JSON.stringify([text.trim(), replyTo?.id || null]); if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() }; inFlight.current = true; setBusy(true); setError('');
    try { await api(`/community/reports/${reportId}/comments`, { method: 'POST', body: JSON.stringify({ clientRequestId: request.current.id, body: text.trim(), parentId: replyTo?.id || null }) }); setText(''); request.current = { key: '', id: '' }; clearReply(); sent(); }
    catch (failure) { setError((failure as Error).message); } finally { inFlight.current = false; setBusy(false); }
  }
  return <div className="cm-comment-composer">{user ? <><CommunityError error={error} />{replyTo && <div className="cm-reply-target">Replying to <strong>{replyTo.author.name}</strong><button className="cm-icon" aria-label="Cancel reply" onClick={clearReply}><X size={16} /></button></div>}<form onSubmit={event => { event.preventDefault(); void send(); }}><textarea ref={textarea} aria-label="Write a comment" placeholder={user.role === 'CITIZEN' ? 'Write a comment...' : 'Write an official reply...'} value={text} maxLength={2000} rows={1} disabled={busy} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void send(); } }} /><button className="cm-send" type="submit" aria-label="Send comment" disabled={busy || !text.trim()}><Send size={19} /></button></form><small>{user.role === 'CITIZEN' ? 'Keep it kind. Comments are public.' : 'Posted publicly with your official role badge.'}{text.length > 1800 && ` ${text.length}/2000`}</small></> : <Link className="cm-button" to="/login" state={{ from: location.pathname }}>Sign in to join the discussion</Link>}</div>;
}
