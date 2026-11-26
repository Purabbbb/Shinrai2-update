import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bell,
  BarChart3,
  BookOpen,
  Building2,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  HardHat,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  MessageSquareText,
  PackageSearch,
  Plus,
  SearchCheck,
  Settings2,
  ShieldCheck,
  UserCheck,
  UserRound,
  X,
} from 'lucide-react';
import { NotificationBell } from '../components/NotificationBell';
import { Brand, PhaseBadge, useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { roleLabel, type Role } from '../types';
import { universityConfig } from '../universityConfig';

export default function PortalLayout({ workspaceRole }: { workspaceRole: Role }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (!user) return null;
  const base = `/${workspaceRole.toLowerCase()}`;
  const RoleIcon = workspaceRole === 'ADMIN'
    ? ShieldCheck
    : workspaceRole === 'STAFF'
      ? HardHat
      : workspaceRole === 'MENTOR'
        ? UserCheck
        : workspaceRole === 'FACULTY'
          ? BookOpen
          : GraduationCap;

  async function signOut(switchRole = false) {
    setSigningOut(true);
    try {
      await logout();
      toast(switchRole ? 'Sign in with another university account.' : 'You have been signed out.');
      navigate('/login');
    } catch (error) {
      toast((error as Error).message);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="portal-shell">
      {menu && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMenu(false)} />}
      <aside className={`sidebar ${menu ? 'is-open' : ''}`}>
        <div className="sidebar-brand">
          <Brand />
          <button className="icon-btn mobile-close" aria-label="Close navigation" onClick={() => setMenu(false)}><X size={20} /></button>
        </div>

        <div className="workspace-switch">
          <span className="role-icon"><RoleIcon size={20} /></span>
          <div>
            <strong>{roleLabel(workspaceRole)}</strong>
            <span>{user.isDemo ? 'Demo account' : universityConfig.shortName}</span>
          </div>
          <LockKeyhole size={13} />
        </div>

        {user.role === 'MENTOR' && (
          <div className="personal-workspace-switch" aria-label="Choose workspace">
            <NavLink to="/mentor/dashboard" className={workspaceRole === 'MENTOR' ? 'selected' : ''} onClick={() => setMenu(false)}>
              <UserCheck size={16} /> Mentor queue
            </NavLink>
            <NavLink to="/faculty/dashboard" className={workspaceRole === 'FACULTY' ? 'selected' : ''} onClick={() => setMenu(false)}>
              <BookOpen size={16} /> My issues
            </NavLink>
          </div>
        )}

        <span className="nav-section-label">CAMPUS PORTAL</span>
        <nav className="sidebar-nav" aria-label="Workspace navigation">
          <NavLink to={`${base}/dashboard`} onClick={() => setMenu(false)}><LayoutDashboard size={18} />Overview</NavLink>

          {(workspaceRole === 'STUDENT' || workspaceRole === 'FACULTY') && (
            <>
              <NavLink to={`${base}/report`} onClick={() => setMenu(false)}><Plus size={18} />Report an issue</NavLink>
              <NavLink to={`${base}/complaints`} onClick={() => setMenu(false)}><ClipboardList size={18} />My issues</NavLink>
            </>
          )}

          {workspaceRole === 'MENTOR' && (
            <NavLink to={`${base}/queue`} onClick={() => setMenu(false)}><ClipboardList size={18} />Mentee issues</NavLink>
          )}

          {workspaceRole === 'STAFF' && (
            <NavLink to={`${base}/tasks`} onClick={() => setMenu(false)}><ClipboardList size={18} />Department queue</NavLink>
          )}

          {workspaceRole === 'ADMIN' && (
            <>
              <NavLink to={`${base}/complaints`} onClick={() => setMenu(false)}><ClipboardList size={18} />All issues</NavLink>
              <NavLink to={`${base}/assignments`} onClick={() => setMenu(false)}><HardHat size={18} />Routing &amp; escalations</NavLink>
              <NavLink to={`${base}/verification`} onClick={() => setMenu(false)}><SearchCheck size={18} />FAQ suggestions</NavLink>
              <NavLink to={`${base}/analytics`} onClick={() => setMenu(false)}><BarChart3 size={18} />Analytics</NavLink>
              <NavLink to={`${base}/sla`} onClick={() => setMenu(false)}><Settings2 size={18} />SLA &amp; Issue Types</NavLink>
              <NavLink to={`${base}/directory`} onClick={() => setMenu(false)}><UserRound size={18} />Users &amp; Mentors</NavLink>
            </>
          )}

          <NavLink to="/help" onClick={() => setMenu(false)}><BookOpen size={18} />Help Center (KB)</NavLink>
          <NavLink to="/lost-found" onClick={() => setMenu(false)}><PackageSearch size={18} />Lost &amp; Found</NavLink>
          <NavLink to="/chat" onClick={() => setMenu(false)}><MessageSquareText size={18} />Campus Assistant</NavLink>
          <NavLink to="/community" onClick={() => setMenu(false)}><UserRound size={18} />Campus Feed</NavLink>
          <NavLink to={`${base}/map`} onClick={() => setMenu(false)}><Building2 size={18} />Issues by Block</NavLink>
          <NavLink to={`${base}/notifications`} onClick={() => setMenu(false)}><Bell size={18} />Notifications</NavLink>
          <NavLink to={`${base}/account`} onClick={() => setMenu(false)}><UserRound size={18} />My account</NavLink>
        </nav>

        <div className="sidebar-bottom">
          <button className="switch-role" onClick={() => void signOut(true)} disabled={signingOut}>
            <ArrowLeftRight size={16} />Switch account
          </button>
          <div className="sidebar-user">
            <div className="avatar">{user.name.split(' ').map(part => part[0]).slice(0, 2).join('')}</div>
            <div>
              <strong>{user.name}</strong>
              <span>{roleLabel(workspaceRole)}</span>
            </div>
            <button className="icon-btn" onClick={() => void signOut()} disabled={signingOut} aria-label="Sign out">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <div className="portal-main">
        <header className="portal-header">
          <div>
            <button className="icon-btn menu-toggle" onClick={() => setMenu(true)} aria-label="Open workspace navigation" aria-expanded={menu}>
              <Menu size={21} />
            </button>
            <span>{roleLabel(workspaceRole)}</span>
            <ChevronRight size={14} />
            <strong>
              {location.pathname.endsWith('/map') ? 'Issues by Block'
                : location.pathname.endsWith('/notifications') ? 'Notifications'
                : location.pathname.includes('/assignments') ? 'Routing & Escalations'
                : location.pathname.endsWith('/tasks') ? 'Department Queue'
                : location.pathname.endsWith('/queue') ? 'Mentee Issues'
                : location.pathname.endsWith('/account') ? 'My Account'
                : location.pathname.endsWith('/report') ? 'Report an Issue'
                : location.pathname.endsWith('/complaints') ? (workspaceRole === 'ADMIN' ? 'All Issues' : 'My Issues')
                : location.pathname.includes('/complaints/') ? 'Issue Details'
                : 'Overview'}
            </strong>
          </div>
          <div>
            <NotificationBell base={base} />
            <PhaseBadge />
            <Link className="icon-btn" to={`${base}/account`} aria-label="Account settings"><Settings2 size={18} /></Link>
          </div>
        </header>
        <main className="portal-content" id="main-content"><Outlet /></main>
        <footer className="portal-footer">
          <span>{universityConfig.name} · Campus Help &amp; Resolution Portal</span>
          <span>{universityConfig.shortName} HELPDESK</span>
        </footer>
      </div>
    </div>
  );
}
