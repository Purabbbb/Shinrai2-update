import { Link } from 'react-router-dom';
import { ArrowRight, Bell, RefreshCw } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { useNotificationActions } from '../hooks/useNotificationActions';
import { ErrorPanel, Spinner } from './ui';
import { NotificationContext } from './NotificationContext';
import { formatDate } from '../types/complaints';
import type { NotificationData } from '../types/notifications';

export function RecentNotifications({ inboxPath }: { inboxPath: string }) {
  // The authenticated endpoint owns recipient filtering; no user ID comes from the client.
  const resource = useResource<NotificationData>('/notifications', { pollMs: 3000 });
  const actions = useNotificationActions(resource.refresh, resource.updatedAt);
  return <section className="panel recent-notifications" aria-label="Recent notifications">
    <div className="panel-heading"><div><span className="eyebrow muted">UPDATES FOR YOU</span><h2>Notifications <span className="notice-count">{resource.data ? `${resource.data.unread} unread` : ''}</span></h2></div>
      <button className="icon-btn" aria-label="Refresh notifications" onClick={resource.refresh}><RefreshCw size={17} /></button></div>
    {actions.error && <p className="work-error" role="alert">{actions.error} Open the update again to retry.</p>}
    {resource.error && <ErrorPanel message={resource.error} retry={resource.refresh} />}
    {resource.loading ? <Spinner label="Loading your notifications…" /> : resource.data && <>
      {resource.data.notifications.length ? <div className="recent-notice-grid">{resource.data.notifications.slice(0, 3).map(item =>
        <article key={item.id} className={`recent-notice ${item.readAt ? 'is-read' : 'is-unread'}`} data-notification-id={item.id} data-notification-type={item.type}>
          <div className="recent-notice-heading"><Bell size={18} /><span>{item.readAt ? 'Read' : 'Unread'}</span><time dateTime={item.createdAt}>{formatDate(item.createdAt, true)}</time></div>
          <h3>{item.title}</h3><p>{item.message}</p><NotificationContext item={item} />
          <Link className="text-link" to={item.path} aria-disabled={actions.busy} onClick={event => void actions.open(event, item)}>View {item.complaint ? 'complaint' : 'update'} <ArrowRight size={15} /></Link>
        </article>)}</div> : <div className="recent-notice-empty"><Bell size={24} /><p>No notifications yet. Saved report and work updates will appear here.</p></div>}
      <Link className="panel-footer-link" to={inboxPath}>All notifications <ArrowRight size={15} /></Link>
    </>}
  </section>;
}
