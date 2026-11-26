import { Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';

export default function CommunityCreate() {
  const { user } = useAuth();
  const base = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty/report' : '/student/report';
  return <Navigate to={base} replace />;
}
