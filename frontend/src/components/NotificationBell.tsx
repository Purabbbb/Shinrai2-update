import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import type { NotificationData } from '../pages/Notifications';
export function NotificationBell({ base }: { base: string }) {
  const resource = useResource<NotificationData>('/notifications?unread=true', { pollMs: 3000 });
  useEffect(() => { window.addEventListener('shinrai:notifications', resource.refresh); return () => window.removeEventListener('shinrai:notifications', resource.refresh); }, [resource.refresh]);
  return <Link to={`${base}/notifications`} className="notification-bell icon-btn" aria-label={resource.error ? 'Notifications, connection unavailable' : `Notifications, ${resource.data?.unread ?? 0} unread`}><Bell size={19} />{resource.error ? <span>!</span> : !!resource.data?.unread && <span>{resource.data.unread > 99 ? '99+' : resource.data.unread}</span>}</Link>;
}
