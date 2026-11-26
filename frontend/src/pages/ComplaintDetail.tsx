import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, CalendarDays, Check, CheckCircle2, Clock3, ImageOff, LockKeyhole, MapPin, Paperclip } from 'lucide-react';
import { LocationMap } from '../components/LocationMap';
import { AnalysisPanel } from '../components/AnalysisPanel';
import { WorkRecord } from '../components/Work';
import { StatusBadge } from '../components/Complaints';
import { ErrorPanel, Spinner } from '../components/ui';
import { useResource } from '../hooks/useResource';
import { fileSize, formatDate, type Complaint, type Evidence } from '../types/complaints';

function EvidenceCard({ media }: { media: Evidence }) {
  const [failed, setFailed] = useState(false);
  return <article className="evidence-card">{failed ? <div className="evidence-unavailable"><ImageOff size={23} /><span>This evidence could not be loaded.</span></div> : media.kind === 'image' ? <a href={media.url} target="_blank" rel="noreferrer"><img src={media.url} alt={media.originalName} onError={() => setFailed(true)} /></a> : <video src={media.url} controls preload="metadata" onError={() => setFailed(true)} />}<div><span><strong>{media.originalName}</strong><small>{fileSize(media.size)}</small></span><a className="icon-btn" href={media.url} target="_blank" rel="noreferrer" aria-label={`Open ${media.originalName}`}><ArrowUpRight size={16} /></a></div></article>;
}

export default function ComplaintDetail() {
  const { id } = useParams(); const location = useLocation();
  const { data, error, loading, refresh } = useResource<{ complaint: Complaint }>(`/complaints/${encodeURIComponent(id || '')}`, { pollMs: 3000 });
  const complaint = data?.complaint;
  return <>
    <Link to="/citizen/complaints" className="back-link report-back"><ArrowLeft size={15} />Back to my complaints</Link>
    {loading ? <Spinner label="Loading your report…" /> : error ? <ErrorPanel message={error} retry={refresh} title="Complaint unavailable." /> : complaint && <>
      {(location.state as { submitted?: boolean } | null)?.submitted && <div className="submission-success" role="status"><CheckCircle2 size={24} /><div><strong>Your report has been received.</strong><p>Keep #{complaint.complaintId} for reference. Your details and evidence are saved.</p></div><Check size={20} /></div>}
      <div className="page-title complaint-detail-title"><div><span className="eyebrow muted">COMPLAINT #{complaint.complaintId}</span><h1>{complaint.title}</h1><p><CalendarDays size={14} />Submitted {formatDate(complaint.createdAt, true)}</p></div><StatusBadge status={complaint.status} /></div>
      {complaint.isDemo && <div className="work-review-note"><p><strong>Synthetic demonstration report.</strong> This record and any illustrated work evidence were created for the capstone demo.</p></div>}<AnalysisPanel complaint={complaint} onChange={() => refresh()} /><div className="complaint-detail-layout"><div className="complaint-detail-main"><WorkRecord complaint={complaint} /><section className="panel"><div className="panel-heading"><h2>The concern</h2><span className="category-chip">{complaint.category || 'Uncategorized'}</span></div><p className="complaint-description">{complaint.description}</p><div className="complaint-facts"><div><span>Complaint ID</span><strong>#{complaint.complaintId}</strong></div><div><span>Category source</span><strong>{complaint.aiAnalysis ? 'Prototype analysis' : complaint.category ? 'Selected by you' : 'Not specified'}</strong></div><div><span>Evidence</span><strong>{complaint.media.length} {complaint.media.length === 1 ? 'file' : 'files'}</strong></div></div></section>
        <section className="panel"><div className="panel-heading"><h2>Submitted evidence</h2><Paperclip size={18} /></div>{complaint.media.length ? <div className="evidence-gallery">{complaint.media.map(media => <EvidenceCard key={media.id} media={media} />)}</div> : <p className="no-evidence">No images or video were attached to this report.</p>}</section>
        <section className="panel complaint-location-panel"><div className="panel-heading"><h2>Issue location</h2><MapPin size={18} /></div><div className="complaint-location-label"><MapPin size={18} /><strong>{complaint.location.label}</strong></div><LocationMap value={complaint.location} /><div className="location-facts"><div><span>Latitude</span><strong>{complaint.location.latitude.toFixed(6)}</strong></div><div><span>Longitude</span><strong>{complaint.location.longitude.toFixed(6)}</strong></div><div><span>Selected using</span><strong>{complaint.location.source === 'GPS' ? 'Device GPS' : complaint.location.source === 'MAP' ? 'Map pin' : 'Coordinates'}</strong></div></div>{complaint.location.source === 'GPS' && complaint.location.accuracyMeters !== null && <p className="gps-accuracy">Reported GPS accuracy: approximately {Math.round(complaint.location.accuracyMeters)} m.</p>}</section>
      </div><aside className="complaint-detail-aside"><section className="panel timeline-panel"><div className="panel-heading"><h2>Complaint history</h2><Clock3 size={18} /></div><ol className="complaint-timeline">{complaint.events.map(event => <li key={event.id}><span><Check size={15} /></span><div><strong>{event.type === 'SUBMITTED' ? 'Submitted' : event.type.replaceAll('_', ' ')}</strong><p>{event.message}</p><time dateTime={event.createdAt}>{formatDate(event.createdAt, true)}</time></div></li>)}</ol><div className="timeline-next"><span /><div><strong>{complaint.status === 'RESOLVED' ? 'Issue resolved' : complaint.parentComplaintId ? 'Shared issue progress' : complaint.resolution ? 'Administrator verification' : complaint.officerName ? 'Field work updates' : 'Officer assignment'}</strong><p>{complaint.status === 'RESOLVED' ? 'The issue is closed. Its resolution record and current status are saved.' : complaint.parentComplaintId ? 'This report follows the status and deadline of its parent issue.' : complaint.resolution ? 'Submitted evidence is awaiting administrator review. Verification closes the issue; rejected work returns to the officer.' : complaint.officerName ? 'Accepted assignments, work notes, and evidence appear in this record.' : 'An administrator will assign an officer from the routed department.'}</p></div></div></section>
        <section className="panel report-next-panel"><LockKeyhole size={23} /><h2>A record you can return to.</h2><p>This report stays in My complaints, including its location, evidence, and submission history.</p><Link className="text-link" to="/citizen/complaints">View my complaints <ArrowUpRight size={15} /></Link></section>
      </aside></div>
    </>}
  </>;
}
