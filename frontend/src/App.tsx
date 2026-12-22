import { Suspense, lazy, useEffect } from 'react';
import CommunityLayout from './layouts/CommunityLayout';
import CommunityFeed from './pages/community/Feed';
import CommunityDetail from './pages/community/Detail';
import CommunityCreate from './pages/community/Create';
import CommunityProfile from './pages/community/Profile';
import CommunityDiscover from './pages/community/Discover';
import CommunityNotifications from './pages/community/Notifications';
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { ChatWidget } from './components/ChatWidget';
import { ErrorPanel, Spinner } from './components/ui';
import { useAuth } from './hooks/useAuth';
import PortalLayout from './layouts/PortalLayout';
import Auth from './pages/Auth';
import Dashboard from './pages/Dashboard';
import Account from './pages/Account';
import CitizenDashboard from './pages/CitizenDashboard';
import ReportIssue from './pages/ReportIssue';
import ComplaintList from './pages/ComplaintList';
import ComplaintDetail from './pages/ComplaintDetail';
import ComplaintAnalysis from './pages/ComplaintAnalysis';
import MentorDashboard from './pages/MentorDashboard';
import OfficerDashboard from './pages/OfficerDashboard';
import OfficerTask from './pages/OfficerTask';
import AdminAssignments from './pages/AdminAssignments';
import AdminDashboard from './pages/AdminDashboard';
import AdminComplaintQueue from './pages/AdminComplaintQueue';
import AdminComplaintDetail from './pages/AdminComplaintDetail';
import AdminSla from './pages/AdminSla';
import CommunityMap from './pages/CommunityMap';
import Notifications from './pages/Notifications';
import HelpCenter from './pages/HelpCenter';
import LostFound from './pages/LostFound';
import HelpChat from './pages/HelpChat';
import { canAccessWorkspace, rolePath, type Role } from './types';
import { universityConfig } from './universityConfig';

const Landing = lazy(() => import('./pages/Landing'));

function AuthRequired() {
  const { user, loading, connectionError, refresh } = useAuth();
  const location = useLocation();
  if (loading) return <div className="fullpage-state"><Spinner /></div>;
  if (connectionError) return <div className="fullpage-state"><ErrorPanel message={connectionError} retry={() => void refresh()} /><Link to="/login" className="text-link">Sign in</Link></div>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  return <Outlet />;
}

function Guard({ role }: { role: Role }) {
  const { user, loading, connectionError, refresh } = useAuth();
  const location = useLocation();
  if (loading) return <div className="fullpage-state"><Spinner /></div>;
  if (connectionError) return <div className="fullpage-state"><ErrorPanel message={connectionError} retry={() => void refresh()} /><Link to="/" className="text-link">Back to home</Link></div>;
  if (!user) return <Navigate to={role === 'ADMIN' ? '/admin/login' : '/login'} state={{ from: location.pathname }} replace />;
  if (!canAccessWorkspace(user, role)) {
    return (
      <div className="fullpage-state">
        <ShieldAlert size={38} />
        <h1>This workspace belongs to a different role.</h1>
        <p>Your account has {user.role.toLowerCase()} access.</p>
        <Link className="btn btn-primary" to={rolePath(user.role)}>Go to my workspace</Link>
      </div>
    );
  }
  return <Outlet />;
}

export default function App() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    const section = location.pathname.endsWith('/report') ? 'Report an issue'
      : location.pathname.startsWith('/help') ? 'Help Center'
      : location.pathname.startsWith('/lost-found') ? 'Lost & Found'
      : location.pathname.startsWith('/chat') ? 'Campus Assistant'
      : location.pathname.includes('/complaints') ? 'Issues'
      : location.pathname.includes('dashboard') ? 'Workspace'
      : location.pathname === '/login' ? 'Sign in'
      : location.pathname === '/register' ? 'University Registration'
      : location.pathname.includes('account') ? 'My account'
      : 'Campus Helpdesk';
    document.title = `${section} · ${universityConfig.shortName}`;
  }, [location.pathname]);

  return (
    <>
      <a href="#main-content" className="skip-link">Skip to content</a>
      <Routes>
        <Route path="/" element={<Suspense fallback={<div className="fullpage-state"><Spinner label="Loading…" /></div>}><Landing /></Suspense>} />
        <Route path="/login" element={<Auth />} />
        <Route path="/admin/login" element={<Auth admin />} />
        <Route path="/register" element={<Auth register />} />

        <Route element={<AuthRequired />}>
          <Route element={<PortalLayout />}>
            <Route path="/help" element={<HelpCenter />} />
            <Route path="/lost-found" element={<LostFound />} />
            <Route path="/chat" element={<HelpChat />} />
            <Route path="/community" element={<CommunityLayout />}>
              <Route index element={<CommunityFeed />} />
              <Route path="grievances" element={<CommunityFeed grievances />} />
              <Route path="discover" element={<CommunityDiscover />} />
              <Route path="reports/:id" element={<CommunityDetail />} />
              <Route path="report" element={<CommunityCreate />} />
              <Route path="profile" element={<CommunityProfile />} />
              <Route path="profile/:id" element={<CommunityProfile />} />
              <Route path="notifications" element={<CommunityNotifications />} />
            </Route>
          </Route>
        </Route>

        {(['STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'] as const).map(role => (
          <Route key={role} element={<Guard role={role} />}>
            <Route path={`/${role.toLowerCase()}`} element={<PortalLayout workspaceRole={role} />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={
                (role === 'STUDENT' || role === 'FACULTY') ? <CitizenDashboard />
                  : role === 'MENTOR' ? <MentorDashboard />
                  : role === 'STAFF' ? <OfficerDashboard />
                  : <AdminDashboard />
              } />
              <Route path="account" element={<Account />} />
              <Route path="map" element={<CommunityMap />} />
              <Route path="notifications" element={<Notifications />} />

              {(role === 'STUDENT' || role === 'FACULTY') && (
                <>
                  <Route path="report" element={<ReportIssue />} />
                  <Route path="complaints" element={<ComplaintList />} />
                  <Route path="complaints/:id" element={<ComplaintDetail />} />
                  <Route path="complaints/:id/analysis" element={<ComplaintAnalysis />} />
                </>
              )}

              {role === 'MENTOR' && (
                <>
                  <Route path="queue" element={<MentorDashboard />} />
                  <Route path="complaints/:id" element={<ComplaintDetail />} />
                </>
              )}

              {role === 'STAFF' && (
                <>
                  <Route path="tasks" element={<OfficerDashboard />} />
                  <Route path="complaints/:id" element={<OfficerTask />} />
                </>
              )}

              {role === 'ADMIN' && (
                <>
                  <Route path="assignments" element={<AdminAssignments />} />
                  <Route path="assignments/:id" element={<AdminComplaintDetail />} />
                  <Route path="complaints" element={<AdminComplaintQueue />} />
                  <Route path="complaints/:id" element={<AdminComplaintDetail />} />
                  <Route path="verification" element={<AdminComplaintQueue verification />} />
                  <Route path="analytics" element={<AdminDashboard />} />
                  <Route path="sla" element={<AdminSla />} />
                  <Route path="directory" element={<Dashboard />} />
                </>
              )}
            </Route>
          </Route>
        ))}

        <Route
          path="*"
          element={
            <main id="main-content" className="fullpage-state">
              <span className="eyebrow muted">404 / PAGE NOT FOUND</span>
              <h1>Let’s find the right path.</h1>
              <p>This page doesn’t exist in the {universityConfig.shortName} Campus Helpdesk.</p>
              <Link to="/" className="btn btn-primary"><ArrowLeft size={16} />Back to {universityConfig.shortName}</Link>
            </main>
          }
        />
      </Routes>
      <ChatWidget />
    </>
  );
}
