import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Bell, Compass, Home, ListChecks, Plus, UserRound, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { Avatar } from '../components/community/Common';
import { rolePath } from '../types';
function Unread() { const resource = useResource<{ unread: number }>('/notifications', { pollMs: 3000 }); return resource.data?.unread ? <span className="cm-unread">{resource.data.unread > 99 ? '99+' : resource.data.unread}</span> : null; }
export default function CommunityLayout() { const { user } = useAuth(); const location = useLocation();
  useEffect(() => { document.body.classList.add('community-mode'); return () => document.body.classList.remove('community-mode'); }, []);
  const links = [{ to: '/community', label: 'Home', icon: Home, end: true }, { to: '/community/grievances', label: 'Grievances', icon: ListChecks }, { to: '/community/discover', label: 'Discover', icon: Compass }, { to: '/community/notifications', label: 'Notifications', icon: Bell }, { to: '/community/profile', label: 'Profile', icon: UserRound }];
  const navigation = links.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end}><span><Icon size={21} strokeWidth={1.8} />{label === 'Notifications' && user && <Unread />}</span><span>{label}</span></NavLink>);
  return <div className="community-app"><aside className="cm-sidebar"><Link className="cm-brand" to="/community"><img className="cm-brand-logo" src="/brand/shinrai-logo.svg" alt="SHINRAI Civic Issue Reporting Web App" /></Link><p>A better city starts with us.</p><nav aria-label="Community navigation">{navigation}</nav><div className="cm-sidebar-foot">{user ? <><Link to={rolePath(user.role)} className="cm-workspace-link">{user.role === 'CITIZEN' ? 'My case dashboard' : 'Official workspace'}<ArrowUpRight size={17} /></Link>{user.role === 'OFFICER' && <Link to="/citizen/dashboard" className="cm-workspace-link">My Citizen workspace<ArrowUpRight size={17} /></Link>}<Link className="cm-author" to="/community/profile"><Avatar author={user} /><span><strong>{user.name}</strong><small>{user.role.toLowerCase()} account</small></span></Link></> : <Link className="cm-button" to="/login" state={{ from: location.pathname }}>Join your community</Link>}</div></aside>
    <div className="cm-workspace"><header className="cm-topbar"><Link className="cm-brand" to="/community"><img className="cm-brand-logo" src="/brand/shinrai-logo.svg" alt="SHINRAI Civic Issue Reporting Web App" /></Link><span className="cm-desktop-tagline">A little care goes a long way.</span><div><Link className="cm-icon cm-header-bell" to="/community/notifications" aria-label="Open notifications"><Bell size={21} />{user && <Unread />}</Link>{user ? <Link to="/community/profile" aria-label="My profile"><Avatar author={user} /></Link> : <><Link className="cm-link" to="/login" state={{ from: location.pathname }}>Sign in</Link><Link className="cm-link cm-admin-login" to="/admin/login">Admin login</Link></>}</div></header><main id="main-content" className="cm-main"><Outlet key={user?.id || 'public'} /></main></div>
    {!location.pathname.includes('/reports/') && !location.pathname.endsWith('/report') && (!user || user.role !== 'ADMIN') && <Link className="cm-fab" to="/community/report" aria-label="Create a report"><Plus size={27} /></Link>}
    <nav className="cm-bottom-nav" aria-label="Mobile navigation">{navigation}</nav>
  </div>;
}
