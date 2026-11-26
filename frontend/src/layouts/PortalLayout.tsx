import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeftRight, ArrowUpRight, Bell, BarChart3, Camera, ChevronRight, CircleHelp, ClipboardList, HardHat, LayoutDashboard, LockKeyhole, LogOut, Map, Menu, Plus, SearchCheck, Settings2, ShieldCheck, UserRound, X } from 'lucide-react';
import { NotificationBell } from '../components/NotificationBell';
import { Brand, PhaseBadge, useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { roleLabel, type Role } from '../types';

export default function PortalLayout({ workspaceRole }: { workspaceRole: Role }) {
  const { user, logout } = useAuth(); const navigate = useNavigate(); const location = useLocation(); const toast = useToast();
  const [menu, setMenu] = useState(false); const [signingOut, setSigningOut] = useState(false);
  if (!user) return null;
  const base = `/${workspaceRole.toLowerCase()}`;
  const RoleIcon = workspaceRole === 'ADMIN' ? ShieldCheck : workspaceRole === 'OFFICER' ? HardHat : UserRound;
  async function signOut(switchRole = false) {
    setSigningOut(true);
    try { await logout(); toast(switchRole ? 'Sign in with your account credentials.' : 'You have been signed out.'); navigate('/login'); }
    catch (error) { toast((error as Error).message); }
    finally { setSigningOut(false); }
  }
  return <div className="portal-shell">
    {menu && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMenu(false)} />}
    <aside className={`sidebar ${menu ? 'is-open' : ''}`}><div className="sidebar-brand"><Brand /><button className="icon-btn mobile-close" aria-label="Close navigation" onClick={() => setMenu(false)}><X size={20} /></button></div>
      <div className="workspace-switch"><span className="role-icon"><RoleIcon size={20} /></span><div><strong>{roleLabel(workspaceRole)} workspace</strong><span>{user.isDemo ? 'Demo account' : workspaceRole === 'CITIZEN' ? 'Personal account' : 'Staff account'}</span></div><LockKeyhole size={13} /></div>
      {user.role === 'OFFICER' && <div className="personal-workspace-switch" aria-label="Choose workspace"><NavLink to="/citizen/dashboard" className={workspaceRole === 'CITIZEN' ? 'selected' : ''} onClick={() => setMenu(false)}><UserRound size={16} />Citizen workspace</NavLink><NavLink to="/officer/dashboard" className={workspaceRole === 'OFFICER' ? 'selected' : ''} onClick={() => setMenu(false)}><HardHat size={16} />Officer workspace</NavLink></div>}
      <span className="nav-section-label">WORKSPACE</span><nav className="sidebar-nav" aria-label="Workspace navigation"><NavLink to="/community" onClick={() => setMenu(false)}><UserRound size={18} />Community feed</NavLink><NavLink to={`${base}/dashboard`} onClick={() => setMenu(false)}><LayoutDashboard size={18} />Overview</NavLink>{workspaceRole === 'CITIZEN' && <><NavLink to={`${base}/report`} onClick={() => setMenu(false)}><Plus size={18} />Report an issue</NavLink><NavLink to={`${base}/complaints`} onClick={() => setMenu(false)}><ClipboardList size={18} />My complaints</NavLink></>}{workspaceRole === 'OFFICER' && <NavLink to={`${base}/tasks`} onClick={() => setMenu(false)}><ClipboardList size={18} />My assignments</NavLink>}{workspaceRole === 'ADMIN' && <><Link to="/admin/directory#add-officer" onClick={() => setMenu(false)}><Plus size={18} />Add officer</Link><NavLink to={`${base}/assignments`} onClick={() => setMenu(false)}><HardHat size={18} />Assignment desk</NavLink>{[["complaints", "Complaint queue", ClipboardList], ["verification", "Verification", SearchCheck], ["analytics", "Analytics", BarChart3], ["sla", "SLA monitoring", Settings2], ["directory", "Directory", UserRound]].map(([path, label, Icon]) => { const NavIcon = Icon as typeof ClipboardList; return <NavLink key={String(path)} to={`${base}/${path}`} onClick={() => setMenu(false)}><NavIcon size={18} />{String(label)}</NavLink>; })}</>}<NavLink to={`${base}/map`} onClick={() => setMenu(false)}><Map size={18} />Issue map</NavLink><NavLink to={`${base}/notifications`} onClick={() => setMenu(false)}><Bell size={18} />Notifications</NavLink>{workspaceRole === 'ADMIN' && <NavLink to={`${base}/cctv`} onClick={() => setMenu(false)}><Camera size={18} />Video reviews</NavLink>}<NavLink to={`${base}/account`} onClick={() => setMenu(false)}><UserRound size={18} />My account</NavLink></nav>
      <div className="sidebar-bottom"><Link to="/roadmap" className="roadmap-callout"><span className="roadmap-icon"><CircleHelp size={19} /></span><strong>Demo walkthrough</strong><p>Explore all nine connected phases.</p><span>View project roadmap <ArrowUpRight size={14} /></span></Link>
        <button className="switch-role" onClick={() => void signOut(true)} disabled={signingOut}><ArrowLeftRight size={16} />Switch account</button>
        <div className="sidebar-user"><div className="avatar">{user.name.split(' ').map(part => part[0]).slice(0, 2).join('')}</div><div><strong>{user.name}</strong><span>{roleLabel(workspaceRole)}</span></div><button className="icon-btn" onClick={() => void signOut()} disabled={signingOut} aria-label="Sign out"><LogOut size={17} /></button></div>
      </div>
    </aside>
    <div className="portal-main"><header className="portal-header"><div><button className="icon-btn menu-toggle" onClick={() => setMenu(true)} aria-label="Open workspace navigation" aria-expanded={menu}><Menu size={21} /></button><span>{roleLabel(workspaceRole)} workspace</span><ChevronRight size={14} /><strong>{location.pathname.includes('/cctv') ? 'Video reviews' : location.pathname.endsWith('/map') ? 'Issue map' : location.pathname.endsWith('/notifications') ? 'Notifications' : location.pathname.includes('/assignments') ? 'Assignment desk' : location.pathname.endsWith('/tasks') ? 'My assignments' : location.pathname.endsWith('/account') ? 'My account' : location.pathname.endsWith('/report') ? 'Report an issue' : location.pathname.endsWith('/complaints') ? (workspaceRole === 'ADMIN' ? 'Complaint queue' : 'My complaints') : location.pathname.endsWith('/analysis') ? 'Complaint analysis' : location.pathname.includes('/complaints/') ? 'Complaint details' : 'Overview'}</strong></div><div><NotificationBell base={base} /><PhaseBadge /><Link className="icon-btn" to={`${base}/account`} aria-label="Account settings"><Settings2 size={18} /></Link></div></header><main className="portal-content" id="main-content"><Outlet /></main><footer className="portal-footer"><span>SHINRAI · From Concern to Completion</span><span>WEB PROTOTYPE / PHASE 09</span></footer></div>
  </div>;
}
