import { formatDate, statusLabel } from '../types/complaints';
import type { PersonalNotification } from '../types/notifications';

export function NotificationContext({ item }: { item: PersonalNotification }) {
  const context = item.complaint;
  if (!context) return null;
  return <div className="notice-context">
    {context.title && <strong>{context.title}</strong>}
    <ul>
      {context.category && <li>Category: {context.category}</li>}
      {context.locationLabel && <li>Location: {context.locationLabel}</li>}
      {context.citizenName && <li>Reported by: {context.citizenName}</li>}
      {context.reportedAt && <li>Reported: <time dateTime={context.reportedAt}>{formatDate(context.reportedAt, true)}</time></li>}
      {context.departmentName && <li>Department: {context.departmentName}</li>}
      {context.officerName && <li>Assigned officer: {context.officerName}</li>}
      {context.resolvedByName && <li>{context.resolutionMethod === 'VERIFIED' ? 'Verified by' : 'Resolved by'}: {context.resolvedByName}</li>}
      {context.resolvedAt && <li>Completed: <time dateTime={context.resolvedAt}>{formatDate(context.resolvedAt, true)}</time></li>}
      {context.status && <li>Status at this update: {statusLabel(context.status)}</li>}
    </ul>
    {item.resolutionSummary && <blockquote><span>Resolution notes</span>{item.resolutionSummary}</blockquote>}
  </div>;
}
