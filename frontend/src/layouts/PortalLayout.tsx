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
  LogOut,
  Menu,
  MessageSquareText,
  PackageSearch,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  SearchCheck,
  Settings2,
  ShieldCheck,
  UserCheck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { NotificationBell } from '../components/NotificationBell';
import { Brand, useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { roleLabel, type Role } from '../types';
import { universityConfig } from '../universityConfig';

const SIDEBAR_STORAGE_KEY = 'mru.sidebar.collapsed';

function getPageTitle(pathname: string, workspaceRole: Role): string {
  if (pathname.endsWith('/map')) return 'Issues by Block';
  if (pathname.endsWith('/notifications')) return 'Notifications';
  if (pathname.includes('/assignments')) return 'Routing & Escalations';
  if (pathname.endsWith('/verification')) return 'FAQ Suggestions';
  if (pathname.endsWith('/analytics')) return 'Analytics';
  if (pathname.endsWith('/sla')) return 'SLA & Issue Types';
  if (pathname.endsWith('/directory')) return 'Users & Mentors';
  if (pathname.endsWith('/tasks')) return 'Department Queue';
  if (pathname.endsWith('/queue')) return 'Mentee Issues';
  if (pathname.endsWith('/account')) return 'My Account';
  if (pathname.endsWith('/report')) return pathname.startsWith('/community') ? 'New Community Post' : 'Report an Issue';
  if (pathname.endsWith('/complaints')) return workspaceRole === 'ADMIN' ? 'All Issues' : 'My Issues';
  if (pathname.includes('/complaints/')) return 'Issue Details';
  if (pathname.startsWith('/help')) return 'Help Center';
  if (pathname.startsWith('/lost-found')) return 'Lost & Found';
  if (pathname.startsWith('/chat')) return 'Campus Assistant';
  if (pathname.startsWith('/community/grievances')) return 'Campus Grievances';
  if (pathname.startsWith('/community/discover')) return 'Discover';
  if (pathname.startsWith('/community/profile')) return 'Community Profile';
  if (pathname.startsWith('/community')) return 'Campus Feed';
  return 'Overview';
}

export default function PortalLayout({ workspaceRole }: { workspaceRole?: Role }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (!user) return null;
  const activeRole: Role = workspaceRole || user.role;
  const base = `/${activeRole.toLowerCase()}`;
  const initials = user.name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase();
  const pageTitle = getPageTitle(location.pathname, activeRole);

  const RoleIcon = activeRole === 'ADMIN'
    ? ShieldCheck
    : activeRole === 'STAFF'
      ? HardHat
      : activeRole === 'MENTOR'
        ? UserCheck
        : activeRole === 'FACULTY'
          ? BookOpen
          : GraduationCap;

  function toggleCollapse() {
    setCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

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

  const closeMobileMenu = () => setMenu(false);

  return (
    <div className={`portal-shell ${collapsed ? 'is-sidebar-collapsed' : ''}`}>
      {menu && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={closeMobileMenu} />}
      <aside className={`sidebar ${menu ? 'is-open' : ''} ${collapsed ? 'is-collapsed' : ''}`}>
        <div className="sidebar-brand">
          <Brand compact={collapsed} />
          <div className="sidebar-brand-actions">
            <button
              type="button"
              className="icon-btn sidebar-collapse-btn"
              onClick={toggleCollapse}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
            <button className="icon-btn mobile-close" aria-label="Close navigation" onClick={closeMobileMenu}>
              <X size={18} />
            </button>
          </div>
        </div>

        {user.role === 'MENTOR' && !collapsed && (
          <div className="personal-workspace-switch" aria-label="Choose workspace">
            <NavLink to="/mentor/dashboard" className={activeRole === 'MENTOR' ? 'selected' : ''} onClick={closeMobileMenu}>
              <UserCheck size={15} /> Mentor queue
            </NavLink>
            <NavLink to="/faculty/dashboard" className={activeRole === 'FACULTY' ? 'selected' : ''} onClick={closeMobileMenu}>
              <BookOpen size={15} /> My issues
            </NavLink>
          </div>
        )}

        <div className="sidebar-scroll">
          <span className="nav-section-label">Workspace</span>
          <nav className="sidebar-nav" aria-label="Workspace navigation">
            <NavLink to={`${base}/dashboard`} onClick={closeMobileMenu} title="Overview">
              <LayoutDashboard size={17} strokeWidth={1.85} />
              <span>Overview</span>
            </NavLink>

            {(activeRole === 'STUDENT' || activeRole === 'FACULTY') && (
              <>
                <NavLink to={`${base}/report`} onClick={closeMobileMenu} title="Report an Issue">
                  <Plus size={17} strokeWidth={1.85} />
                  <span>Report an Issue</span>
                </NavLink>
                <NavLink to={`${base}/complaints`} onClick={closeMobileMenu} title="My Issues">
                  <ClipboardList size={17} strokeWidth={1.85} />
                  <span>My Issues</span>
                </NavLink>
              </>
            )}

            {activeRole === 'MENTOR' && (
              <NavLink to={`${base}/queue`} onClick={closeMobileMenu} title="Mentee Issues">
                <ClipboardList size={17} strokeWidth={1.85} />
                <span>Mentee Issues</span>
              </NavLink>
            )}

            {activeRole === 'STAFF' && (
              <NavLink to={`${base}/tasks`} onClick={closeMobileMenu} title="Department Queue">
                <ClipboardList size={17} strokeWidth={1.85} />
                <span>Department Queue</span>
              </NavLink>
            )}

            {activeRole === 'ADMIN' && (
              <>
                <NavLink to={`${base}/complaints`} onClick={closeMobileMenu} title="All Issues">
                  <ClipboardList size={17} strokeWidth={1.85} />
                  <span>All Issues</span>
                </NavLink>
                <NavLink to={`${base}/assignments`} onClick={closeMobileMenu} title="Routing & Escalations">
                  <HardHat size={17} strokeWidth={1.85} />
                  <span>Routing &amp; Escalations</span>
                </NavLink>
                <NavLink to={`${base}/verification`} onClick={closeMobileMenu} title="FAQ Suggestions">
                  <SearchCheck size={17} strokeWidth={1.85} />
                  <span>FAQ Suggestions</span>
                </NavLink>
                <NavLink to={`${base}/analytics`} onClick={closeMobileMenu} title="Analytics">
                  <BarChart3 size={17} strokeWidth={1.85} />
                  <span>Analytics</span>
                </NavLink>
                <NavLink to={`${base}/sla`} onClick={closeMobileMenu} title="SLA & Issue Types">
                  <Settings2 size={17} strokeWidth={1.85} />
                  <span>SLA &amp; Issue Types</span>
                </NavLink>
                <NavLink to={`${base}/directory`} onClick={closeMobileMenu} title="Users & Mentors">
                  <UserRound size={17} strokeWidth={1.85} />
                  <span>Users &amp; Mentors</span>
                </NavLink>
              </>
            )}
          </nav>

          <span className="nav-section-label">Campus Services</span>
          <nav className="sidebar-nav" aria-label="Campus services navigation">
            <NavLink to="/help" onClick={closeMobileMenu} title="Help Center">
              <BookOpen size={17} strokeWidth={1.85} />
              <span>Help Center</span>
            </NavLink>
            <NavLink to="/lost-found" onClick={closeMobileMenu} title="Lost & Found">
              <PackageSearch size={17} strokeWidth={1.85} />
              <span>Lost &amp; Found</span>
            </NavLink>
            <NavLink to="/chat" onClick={closeMobileMenu} title="Campus Assistant">
              <MessageSquareText size={17} strokeWidth={1.85} />
              <span>Campus Assistant</span>
            </NavLink>
            <NavLink to="/community" onClick={closeMobileMenu} title="Campus Feed">
              <Users size={17} strokeWidth={1.85} />
              <span>Campus Feed</span>
            </NavLink>
            <NavLink to={`${base}/map`} onClick={closeMobileMenu} title="Issues by Block">
              <Building2 size={17} strokeWidth={1.85} />
              <span>Issues by Block</span>
            </NavLink>
          </nav>

          <span className="nav-section-label">Account</span>
          <nav className="sidebar-nav" aria-label="Account navigation">
            <NavLink to={`${base}/notifications`} onClick={closeMobileMenu} title="Notifications">
              <Bell size={17} strokeWidth={1.85} />
              <span>Notifications</span>
            </NavLink>
            <NavLink to={`${base}/account`} onClick={closeMobileMenu} title="My Account">
              <UserRound size={17} strokeWidth={1.85} />
              <span>My Account</span>
            </NavLink>
          </nav>
        </div>

        <div className="sidebar-bottom">
          {!collapsed && (
            <button className="switch-role" onClick={() => void signOut(true)} disabled={signingOut}>
              <ArrowLeftRight size={14} />
              <span>Switch account</span>
            </button>
          )}
          <div className="sidebar-user">
            <div className="avatar" title={`${user.name} (${roleLabel(activeRole)})`}>{initials}</div>
            {!collapsed && (
              <div className="sidebar-user-meta">
                <strong>{user.name}</strong>
                <span>
                  <RoleIcon size={11} />
                  {roleLabel(activeRole)} · {user.isDemo ? 'Demo' : universityConfig.shortName}
                </span>
              </div>
            )}
            <button
              className="icon-btn sidebar-logout-btn"
              onClick={() => void signOut()}
              disabled={signingOut}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="portal-main">
        <header className="portal-header">
          <div className="portal-breadcrumb">
            <button
              className="icon-btn menu-toggle"
              onClick={() => setMenu(true)}
              aria-label="Open workspace navigation"
              aria-expanded={menu}
            >
              <Menu size={20} />
            </button>
            <Link to={`${base}/dashboard`} className="breadcrumb-root">{universityConfig.shortName} Portal</Link>
            <ChevronRight size={13} className="breadcrumb-sep" />
            <span className="breadcrumb-role">{roleLabel(activeRole)}</span>
            <ChevronRight size={13} className="breadcrumb-sep" />
            <strong className="breadcrumb-current">{pageTitle}</strong>
          </div>
          <div className="portal-header-actions">
            <NotificationBell base={base} />
            <Link
              className="header-profile-link"
              to={`${base}/account`}
              aria-label="Account settings"
              title={`${user.name} — Account settings`}
            >
              <span className="header-avatar">{initials}</span>
              <span className="header-user-name">{user.name.split(' ')[0]}</span>
            </Link>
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
