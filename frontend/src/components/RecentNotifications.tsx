import { Link } from 'react-router-dom';
import { ArrowRight, Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { useNotificationActions } from '../hooks/useNotificationActions';
import { ErrorPanel, Spinner } from './ui';
import { formatDate, statusLabel } from '../types/complaints';
import type { NotificationData } from '../types/notifications';

export function RecentNotifications({ inboxPath }: { inboxPath: string }) {
  // The authenticated endpoint owns recipient filtering; no user ID comes from the client.
  const resource = useResource<NotificationData>('/notifications', { pollMs: 3000 });
  const actions = useNotificationActions(resource.refresh, resource.updatedAt);

  const items = resource.data?.notifications.slice(0, 5) ?? [];
  const unread = resource.data?.unread ?? 0;

  return (
    <section className="mru-panel mru-notifications-panel" aria-label="Recent notifications">
      <div className="mru-panel-header">
        <div className="mru-panel-title-group">
          <h2>Notifications</h2>
          {resource.data && (
            <span className={`mru-count-pill ${unread > 0 ? 'has-unread' : ''}`}>
              {unread > 0 ? `${unread} unread` : 'All caught up'}
            </span>
          )}
        </div>
        <div className="mru-panel-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label="Refresh notifications"
            onClick={resource.refresh}
            title="Refresh notifications"
          >
            <RefreshCw size={15} />
          </button>
          <Link className="mru-text-action" to={inboxPath}>
            View all <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      {actions.error && (
        <p className="mru-inline-error" role="alert">
          {actions.error} Open the update again to retry.
        </p>
      )}
      {resource.error && <ErrorPanel message={resource.error} retry={resource.refresh} />}

      {resource.loading ? (
        <Spinner label="Loading notifications…" />
      ) : resource.data ? (
        items.length ? (
          <ul className="mru-notice-feed">
            {items.map(item => {
              const isUnread = !item.readAt;
              return (
                <li key={item.id} className={`mru-notice-item ${isUnread ? 'is-unread' : 'is-read'}`}>
                  <Link
                    to={item.path}
                    className="mru-notice-link"
                    aria-disabled={actions.busy}
                    onClick={event => void actions.open(event, item)}
                    data-notification-id={item.id}
                    data-notification-type={item.type}
                  >
                    <span className={`mru-notice-dot ${isUnread ? 'unread' : 'read'}`} aria-hidden="true" />
                    <div className="mru-notice-body">
                      <div className="mru-notice-top">
                        <strong className="mru-notice-title">{item.title}</strong>
                        <time className="mru-notice-time" dateTime={item.createdAt}>
                          {formatDate(item.createdAt, true)}
                        </time>
                      </div>
                      <p className="mru-notice-desc">{item.message}</p>
                      <div className="mru-notice-meta">
                        {item.complaint?.complaintId && (
                          <span className="mru-issue-id">#{item.complaint.complaintId}</span>
                        )}
                        {item.complaint?.status && (
                          <span className={`mru-status-pill status-${item.complaint.status.toLowerCase()}`}>
                            {statusLabel(item.complaint.status)}
                          </span>
                        )}
                        {!isUnread && (
                          <span className="mru-read-tag">
                            <CheckCheck size={12} /> Read
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mru-empty-compact">
            <Bell size={18} />
            <p>No notifications yet. Ticket and campus updates will appear here.</p>
          </div>
        )
      ) : null}
    </section>
  );
}
