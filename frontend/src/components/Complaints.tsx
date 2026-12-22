import { Link } from 'react-router-dom';
import { ArrowUpRight, ClipboardList, MapPin, Paperclip, Plus } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { formatDate, statusLabel, type Complaint } from '../types/complaints';

export function StatusBadge({ status }: { status: string }) { return <span className={`complaint-status ${status.toLowerCase()}`}><span />{statusLabel(status)}</span>; }
export function ComplaintCards({ complaints }: { complaints: Complaint[] }) {
  const { user } = useAuth();
  const base = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty' : '/student';
  return <div className="complaint-cards">{complaints.map(complaint => <Link to={`${base}/complaints/${complaint.complaintId}`} className="complaint-card" key={complaint.id}>
    <div className="complaint-card-top"><span className="complaint-reference">#{complaint.complaintId}</span><StatusBadge status={complaint.status} /></div>
    {complaint.isDemo && <span className="demo-badge">SYNTHETIC DEMO</span>}<h3>{complaint.title}</h3><p className="complaint-excerpt">{complaint.description}</p>
    <div className="complaint-place"><MapPin size={14} /><span>{complaint.location.label}</span></div>
    <p className="complaint-assignment">{complaint.assignment ? `Assigned to ${complaint.assignment.officerName || 'a field officer'}` : complaint.officerName ? `Assigned to ${complaint.officerName}` : 'Awaiting officer assignment'}</p>
    <div className="complaint-card-bottom"><span className="category-chip">{complaint.category || 'Uncategorized'}</span><span><Paperclip size={12} />{complaint.media.length}</span><time dateTime={complaint.createdAt}>{formatDate(complaint.createdAt)}</time><ArrowUpRight size={15} /></div>
  </Link>)}</div>;
}
export function EmptyComplaints({ filtered = false }: { filtered?: boolean }) {
  const { user } = useAuth();
  const base = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty' : '/student';
  return <div className="empty-workspace complaint-empty"><span className="feature-icon purple"><ClipboardList size={27} /></span><h3>{filtered ? 'No reports match these filters.' : 'Your first report starts a conversation.'}</h3><p>{filtered ? 'Try another search or clear your filters to see your complaints.' : 'A photo, a location, and a few details help bring a civic issue into focus. Your reports will appear here.'}</p>{!filtered && <Link className="btn btn-primary" to={`${base}/report`}><Plus size={16} />Report your first issue</Link>}</div>;
}
