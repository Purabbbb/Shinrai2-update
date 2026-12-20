import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Compass, Home, ListChecks, Plus, UserRound } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export default function CommunityLayout() {
  const { user } = useAuth();
  const location = useLocation();
  useEffect(() => {
    document.body.classList.add('community-mode');
    return () => document.body.classList.remove('community-mode');
  }, []);

  const links = [
    { to: '/community', label: 'Feed', icon: Home, end: true },
    { to: '/community/grievances', label: 'Grievances', icon: ListChecks },
    { to: '/community/discover', label: 'Discover', icon: Compass },
    { to: '/community/profile', label: 'Profile', icon: UserRound },
  ];

  return (
    <div className="community-app mru-community-shell">
      <nav className="mru-community-subnav" aria-label="Campus Feed sections">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}>
            <Icon size={15} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="cm-main-inner">
        <Outlet key={user?.id || 'public'} />
      </div>
      {!location.pathname.includes('/reports/') && !location.pathname.endsWith('/report') && (!user || user.role !== 'ADMIN') && (
        <Link className="cm-fab" to="/community/report" aria-label="Create a report">
          <Plus size={24} />
        </Link>
      )}
    </div>
  );
}
