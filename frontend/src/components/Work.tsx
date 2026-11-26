import { useEffect, useState } from 'react';
import { Check, Clock3, HardHat, ImageIcon, ShieldCheck } from 'lucide-react';
import { formatDate, statusLabel, type Complaint } from '../types/complaints';

export function SlaCountdown({ deadline, resolved = false }: { deadline: string | null; resolved?: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  if (resolved) return <span className="sla-status">Resolved</span>;
  if (!deadline) return <span className="sla-status">No deadline set</span>;
  const difference = +new Date(deadline) - now;
  const minutes = Math.max(1, Math.ceil(Math.abs(difference) / 60000));
  const hours = Math.floor(minutes / 60); const days = Math.floor(hours / 24);
  const duration = `${days ? `${days}d ` : ''}${hours % 24 ? `${hours % 24}h ` : ''}${minutes % 60 || !hours ? `${minutes % 60}m` : ''}`.trim();
  return <span className={`sla-status ${difference < 0 ? 'breached' : ''}`} title={`Target: ${formatDate(deadline, true)}`}><Clock3 size={14} />{difference < 0 ? `Overdue by ${duration}` : `${duration} remaining`}</span>;
}

export function WorkRecord({ complaint }: { complaint: Complaint }) {
  const notes = complaint.events.filter(event => event.type === 'WORK_NOTE');
  if (!complaint.officerId) return null;
  return <section className="panel work-record"><div className="panel-heading"><div><span className="eyebrow muted">FROM ASSIGNMENT TO ACTION</span><h2>Field work record</h2></div><HardHat size={23} /></div>
    {complaint.status === 'IN_PROGRESS' && complaint.resolutionReviews?.at(-1)?.decision === 'REJECTED' && <div className="work-review-note rework-banner"><ShieldCheck size={22} /><p><strong>Returned for rework</strong><br />{complaint.resolutionReviews.at(-1)!.notes}<br />A new after photo and resolution submission are required. The previous submission is preserved below.</p></div>}
    <div className="work-assignee"><div><span>Assigned officer</span><strong>{complaint.officerName || 'Assigned field officer'}</strong><small>{complaint.assignedAt && formatDate(complaint.assignedAt, true)}</small></div><SlaCountdown deadline={complaint.slaDeadline} resolved={complaint.status === 'RESOLVED'} /></div>
    {complaint.status === 'RESOLVED' && <dl className="resolution-facts">
      {complaint.departmentName && <div><dt>Department</dt><dd>{complaint.departmentName}</dd></div>}
      {complaint.resolutionMethod === 'VERIFIED' && complaint.officerName && <div><dt>Work completed by</dt><dd>{complaint.officerName}</dd></div>}
      {complaint.resolvedByName && <div><dt>{complaint.resolutionMethod === 'VERIFIED' ? 'Verified by' : 'Resolved by'}</dt><dd>{complaint.resolvedByName}</dd></div>}
      {complaint.resolvedAt && <div><dt>{complaint.resolutionMethod === 'VERIFIED' ? 'Verified closure' : 'Resolved at'}</dt><dd><time dateTime={complaint.resolvedAt}>{formatDate(complaint.resolvedAt, true)}</time></dd></div>}
    </dl>}
    <div className="work-comparison">{(complaint.resolutionMethod?.startsWith('DIRECT_') && !complaint.workEvidence.some(item => item.stage === 'BEFORE') ? ['AFTER'] as const : ['BEFORE', 'AFTER'] as const).map(stage => {
      const evidence = complaint.workEvidence.find(item => item.stage === stage);
      return <figure key={stage}><figcaption><span>{stage === 'BEFORE' ? 'Before work' : 'After work'}</span>{evidence && <Check size={15} />}</figcaption>{evidence ? <><a href={evidence.url} target="_blank" rel="noreferrer"><img src={evidence.url} alt={`${stage === 'BEFORE' ? 'Before' : 'After'} work evidence`} loading="lazy" /></a><small>Uploaded {formatDate(evidence.createdAt, true)}</small></> : <div className="work-photo-empty"><ImageIcon size={25} /><span>{complaint.resolutionMethod?.startsWith('DIRECT_') ? 'No proof image supplied' : 'Photo not uploaded yet'}</span></div>}</figure>;
    })}</div>
    {notes.length > 0 && <div className="saved-work-notes"><h3>Work notes</h3>{notes.map(note => <article key={note.id}><p>{note.message}</p><time dateTime={note.createdAt}>{formatDate(note.createdAt, true)}</time></article>)}</div>}
    {complaint.resolution && <div className="resolution-receipt"><ShieldCheck size={23} /><div><h3>{complaint.status === 'RESOLVED' ? (complaint.resolutionMethod === 'VERIFIED' ? 'Resolution verified' : 'Issue resolved') : 'Awaiting administrator verification'}</h3><p>{complaint.resolution.notes || 'No resolution notes supplied.'}</p><small>Submitted {formatDate(complaint.resolution.submittedAt, true)}{complaint.status !== 'RESOLVED' && ' · The complaint remains open until verified.'}</small></div></div>}
    {!!complaint.resolutionReviews?.length && <div className="review-history"><h3>Verification history</h3>{complaint.resolutionReviews.map((review, index) => <article key={review.id}><details open={index === complaint.resolutionReviews.length - 1}><summary>Review {index + 1} · {review.decision === 'VERIFIED' ? 'Verified' : 'Returned for rework'} · {review.reviewerName}</summary><p>{review.notes}</p><time dateTime={review.reviewedAt}>{formatDate(review.reviewedAt, true)}</time><p><strong>Officer submission:</strong> {review.submission.notes}</p><small>Submitted {formatDate(review.submission.submittedAt, true)}</small><div className="work-comparison">{review.evidence.map(item => <figure key={item.id}><figcaption>{item.stage === 'BEFORE' ? 'Reviewed before photo' : 'Reviewed after photo'}</figcaption><a href={item.url} target="_blank" rel="noreferrer"><img src={item.url} alt={`Review ${index + 1} ${item.stage.toLowerCase()} evidence`} loading="lazy" /></a></figure>)}</div></details></article>)}</div>}
  </section>;
}

export function TaskHistory({ complaint }: { complaint: Complaint }) {
  return <section className="panel timeline-panel"><div className="panel-heading"><h2>Complaint history</h2><Clock3 size={18} /></div><ol className="complaint-timeline">{complaint.events.map(event => <li key={event.id}><span><Check size={15} /></span><div><strong>{statusLabel(event.type)}</strong><p>{event.message}</p><time dateTime={event.createdAt}>{formatDate(event.createdAt, true)}</time></div></li>)}</ol></section>;
}
