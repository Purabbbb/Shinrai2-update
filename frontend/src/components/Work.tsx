import { useEffect, useState } from 'react';
import { Check, Clock3, HardHat, ImageIcon, ShieldCheck } from 'lucide-react';
import { formatDate, statusLabel, type Complaint } from '../types/complaints';

export function SlaCountdown({ deadline, resolved = false }: { deadline: string | null; resolved?: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  if (resolved) return <span className="sla-status">Completed</span>;
  if (!deadline) return <span className="sla-status">No SLA set</span>;
  const difference = +new Date(deadline) - now;
  const minutes = Math.max(1, Math.ceil(Math.abs(difference) / 60000));
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const duration = `${days ? `${days}d ` : ''}${hours % 24 ? `${hours % 24}h ` : ''}${minutes % 60 || !hours ? `${minutes % 60}m` : ''}`.trim();
  return <span className={`sla-status ${difference < 0 ? 'breached' : ''}`} title={`Target: ${formatDate(deadline, true)}`}><Clock3 size={14} />{difference < 0 ? `Overdue by ${duration}` : `${duration} remaining`}</span>;
}

export function WorkRecord({ complaint }: { complaint: Complaint }) {
  const notes = complaint.events.filter(event => event.type === 'WORK_NOTE');
  const isDone = ['SOLVED', 'CLOSED'].includes(complaint.status);
  if (!complaint.officerId && !complaint.resolution) return null;

  return (
    <section className="panel work-record">
      <div className="panel-heading">
        <div><span className="eyebrow muted">DEPARTMENT WORK RECORD</span><h2>Resolution &amp; Evidence</h2></div>
        <HardHat size={23} />
      </div>
      <div className="work-assignee">
        <div>
          <span>Assigned staff</span>
          <strong>{complaint.officerName || 'Department Staff'}</strong>
          <small>{complaint.assignedAt && formatDate(complaint.assignedAt, true)}</small>
        </div>
        <SlaCountdown deadline={complaint.slaDeadline} resolved={isDone} />
      </div>

      {isDone && (
        <dl className="resolution-facts">
          {complaint.departmentName && <div><dt>Department</dt><dd>{complaint.departmentName}</dd></div>}
          {complaint.resolvedByName && <div><dt>Solved by</dt><dd>{complaint.resolvedByName}</dd></div>}
          {complaint.resolvedAt && <div><dt>Solved at</dt><dd><time dateTime={complaint.resolvedAt}>{formatDate(complaint.resolvedAt, true)}</time></dd></div>}
        </dl>
      )}

      {complaint.workEvidence.length > 0 && (
        <div className="work-comparison">
          {(['BEFORE', 'AFTER'] as const).map(stage => {
            const evidence = complaint.workEvidence.find(item => item.stage === stage);
            return (
              <figure key={stage}>
                <figcaption><span>{stage === 'BEFORE' ? 'Before work' : 'After work'}</span>{evidence && <Check size={15} />}</figcaption>
                {evidence ? (
                  <>
                    <a href={evidence.url} target="_blank" rel="noreferrer"><img src={evidence.url} alt={`${stage} evidence`} loading="lazy" /></a>
                    <small>Uploaded {formatDate(evidence.createdAt, true)}</small>
                  </>
                ) : (
                  <div className="work-photo-empty"><ImageIcon size={25} /><span>Not uploaded</span></div>
                )}
              </figure>
            );
          })}
        </div>
      )}

      {notes.length > 0 && (
        <div className="saved-work-notes">
          <h3>Work notes</h3>
          {notes.map(note => <article key={note.id}><p>{note.message}</p><time dateTime={note.createdAt}>{formatDate(note.createdAt, true)}</time></article>)}
        </div>
      )}

      {complaint.resolution && (
        <div className="resolution-receipt">
          <ShieldCheck size={23} />
          <div>
            <h3>{isDone ? 'Marked Solved' : 'Resolution Note'}</h3>
            <p>{complaint.resolution.notes || 'No resolution notes supplied.'}</p>
            <small>Submitted {formatDate(complaint.resolution.submittedAt, true)}</small>
          </div>
        </div>
      )}
    </section>
  );
}

export function TaskHistory({ complaint }: { complaint: Complaint }) {
  return (
    <section className="panel timeline-panel">
      <div className="panel-heading"><h2>Issue Timeline</h2><Clock3 size={18} /></div>
      <ol className="complaint-timeline">
        {complaint.events.map(event => (
          <li key={event.id}>
            <span><Check size={15} /></span>
            <div>
              <strong>{statusLabel(event.type)}</strong>
              <p>{event.message}</p>
              <time dateTime={event.createdAt}>{formatDate(event.createdAt, true)}</time>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
