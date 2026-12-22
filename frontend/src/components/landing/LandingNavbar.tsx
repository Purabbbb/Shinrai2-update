import { useEffect, useState } from 'react';
import { Menu, Search, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { universityConfig } from '../../universityConfig';

interface LandingNavbarProps {
  onOpenPalette: () => void;
  onNavigate: (to: string) => void;
}

const NAV_LINKS = [
  { href: '#services', label: 'Services' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#campus', label: 'Campus' },
  { href: '#faq', label: 'FAQ' },
];

function roleDashboardPath(role?: string): string {
  switch (role?.toLowerCase()) {
    case 'admin':
      return '/admin';
    case 'faculty':
      return '/faculty';
    case 'mentor':
      return '/mentor';
    case 'staff':
      return '/staff';
    default:
      return '/student';
  }
}

export function LandingNavbar({ onOpenPalette, onNavigate }: LandingNavbarProps) {
  const { user } = useAuth();
  const [condensed, setCondensed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setCondensed(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const reportTarget = user ? `${roleDashboardPath(user.role)}/report` : '/login?next=/student/report';

  return (
    <header className={`lp-nav${condensed ? ' lp-nav-sticky lp-nav-condensed' : ''}`}>
      <div className="lp-container">
        <div className="lp-nav-inner">
          <a
            href="/"
            className="lp-brand"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
          >
            <img src={universityConfig.logoPath} alt={universityConfig.name} width={36} height={36} />
            <span className="lp-brand-text">
              <span className="lp-brand-name">{universityConfig.name}</span>
              <span className="lp-brand-sub">Campus Helpdesk</span>
            </span>
          </a>

          <nav className="lp-nav-links" aria-label="Primary">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href} className="lp-nav-link">
                {link.label}
              </a>
            ))}
          </nav>

          <div className="lp-nav-actions">
            <button
              type="button"
              className="lp-btn-icon"
              aria-label="Open quick search"
              onClick={onOpenPalette}
            >
              <Search size={18} aria-hidden="true" />
            </button>

            <div className="lp-nav-desktop-btns">
              {user ? (
                <button
                  type="button"
                  className="lp-btn lp-btn-primary"
                  onClick={() => onNavigate(roleDashboardPath(user.role))}
                >
                  Go to dashboard
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="lp-btn lp-btn-ghost"
                    onClick={() => onNavigate('/login')}
                  >
                    Log in
                  </button>
                  <button
                    type="button"
                    className="lp-btn lp-btn-primary"
                    onClick={() => onNavigate(reportTarget)}
                  >
                    Report an issue
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              className="lp-btn-icon lp-mobile-menu-btn"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {drawerOpen && (
        <div
          className="lp-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          onClick={() => setDrawerOpen(false)}
        >
          <div className="lp-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="lp-brand-name">{universityConfig.shortName} Helpdesk</span>
              <button
                type="button"
                className="lp-btn-icon"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <nav className="lp-drawer-links" aria-label="Mobile">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="lp-drawer-link"
                  onClick={() => setDrawerOpen(false)}
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <div style={{ marginTop: 'auto', display: 'grid', gap: 10 }}>
              {user ? (
                <button
                  type="button"
                  className="lp-btn lp-btn-primary"
                  onClick={() => {
                    setDrawerOpen(false);
                    onNavigate(roleDashboardPath(user.role));
                  }}
                >
                  Go to dashboard
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="lp-btn lp-btn-ghost"
                    onClick={() => {
                      setDrawerOpen(false);
                      onNavigate('/login');
                    }}
                  >
                    Log in
                  </button>
                  <button
                    type="button"
                    className="lp-btn lp-btn-primary"
                    onClick={() => {
                      setDrawerOpen(false);
                      onNavigate(reportTarget);
                    }}
                  >
                    Report an issue
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
