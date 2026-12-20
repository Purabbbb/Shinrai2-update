import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Loader2, X } from 'lucide-react';
import { universityConfig } from '../universityConfig';

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={`brand ${compact ? 'brand-compact' : ''}`} aria-label={`${universityConfig.name} home`}>
      {compact ? (
        <img className="brand-logo-mark" src="/brand/mru-favicon.png" alt={universityConfig.shortName} />
      ) : (
        <span className="brand-lockup">
          <img className="brand-logo" src={universityConfig.logoPath} alt={`${universityConfig.name} logo`} />
          <span className="brand-sub">Campus Helpdesk</span>
        </span>
      )}
    </Link>
  );
}

export function Spinner({ label = 'Loading your workspace…' }: { label?: string }) {
  return <div className="loading-state" role="status"><Loader2 className="spin" size={22} /><span>{label}</span></div>;
}

export function PhaseBadge({ children = `${universityConfig.name}` }: { children?: ReactNode }) {
  return <span className="phase-badge"><span />{children}</span>;
}

export function ErrorPanel({ message, retry, title = 'We couldn’t load this page.' }: { message: string; retry?: () => void; title?: string }) {
  return (
    <div className="error-panel" role="alert">
      <strong>{title}</strong>
      <p>{message}</p>
      {retry && <button className="btn btn-secondary btn-small" onClick={retry}>Try again <ArrowRight size={15} /></button>}
    </div>
  );
}

const ToastContext = createContext<(message: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <ToastContext.Provider value={message => setToast({ message, id: Date.now() })}>
      {children}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={19} />
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={16} /></button>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
