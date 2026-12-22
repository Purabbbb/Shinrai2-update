import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FilePlus2, LogIn, MessageSquareText, PackageSearch, Search, UserPlus, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (to: string) => void;
}

export function CommandPalette({ open, onClose, onNavigate }: CommandPaletteProps) {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo(() => {
    const base = user ? `/${user.role === 'FACULTY' || user.role === 'MENTOR' ? 'faculty' : 'student'}` : '';
    return [
      {
        label: 'Report an issue',
        hint: 'Submit IT, facility, hostel, or confidential ticket',
        to: user ? `${base}/report` : '/login?next=/student/report',
        icon: FilePlus2,
      },
      {
        label: 'Help center',
        hint: 'Search Knowledge Base & quick-fix checklists',
        to: user ? '/help' : '/login?next=/help',
        icon: BookOpen,
      },
      {
        label: 'Lost & Found',
        hint: 'Post or claim lost items on campus',
        to: user ? '/lost-found' : '/login?next=/lost-found',
        icon: PackageSearch,
      },
      {
        label: 'Campus assistant',
        hint: 'Ask AI grounded in university guides',
        to: user ? '/chat' : '/login?next=/chat',
        icon: MessageSquareText,
      },
      {
        label: 'Login',
        hint: 'Sign in with your university email',
        to: '/login',
        icon: LogIn,
      },
      {
        label: 'Register',
        hint: 'Create a student or faculty account',
        to: '/register',
        icon: UserPlus,
      },
    ];
  }, [user]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(i => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx(i => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx(i => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[selectedIdx]) {
      e.preventDefault();
      const target = filtered[selectedIdx]!.to;
      onClose();
      onNavigate(target);
    }
  }

  return (
    <div className="lp-palette-backdrop" onClick={onClose}>
      <div
        className="lp-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Quick command palette"
        onClick={e => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="lp-palette-input-row">
          <Search size={17} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Jump to Report an issue, Help center, Lost & Found, Assistant…"
            aria-label="Search portal destinations"
          />
          <button type="button" className="lp-icon-btn" aria-label="Close command palette" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <ul className="lp-palette-list" role="listbox" aria-label="Available destinations">
          {filtered.length ? (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              return (
                <li key={item.label} role="option" aria-selected={idx === selectedIdx}>
                  <button
                    type="button"
                    className={`lp-palette-item ${idx === selectedIdx ? 'is-selected' : ''}`}
                    onClick={() => {
                      onClose();
                      onNavigate(item.to);
                    }}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <div>
                      <strong>{item.label}</strong>
                      <span>{item.hint}</span>
                    </div>
                  </button>
                </li>
              );
            })
          ) : (
            <li className="lp-palette-empty">No matching destinations.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
