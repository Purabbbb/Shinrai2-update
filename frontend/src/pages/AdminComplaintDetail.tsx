import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import { DirectResolution } from '../components/DirectResolution';
import { StatusBadge } from '../components/Complaints';
import { SlaCountdown, WorkRecord, TaskHistory } from '../components/Work';
import { formatDate, type Complaint } from '../types/complaints';
import type { AdminConfig, AdminDetail } from '../types/admin';

function DetailBody({ initial, config, refresh }: { initial: AdminDetail; config: AdminConfig | null; refresh: () => void }) {
  const [complaint, setComplaint] = useState(initial.complaint);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [officer, setOfficer] = useState('');
  const [priority, setPriority] = useState('');
  const [department, setDepartment] = useState('');
  const [reason, setReason] = useState('');
  const [action, setAction] = useState<'PRIORITY' | 'DEPARTMENT' | 'ESCALATE'>('PRIORITY');
  const pending = useRef<{ key: string; body: Record<string, unknown> } | null>(null);
  const toast = useToast();

  useEffect(() => { if (!busy && !pending.current) setComplaint(v => initial.complaint.workVersion >= v.workVersion ? initial.complaint : v); }, [initial, busy]);

  const isClosed = ['SOLVED', 'CLOSED', 'REJECTED'].includes(complaint.status);
  const eligible = config?.officers.filter(item => item.departmentId === complaint.departmentId && item.id !== complaint.officerId) || [];

  async function command(endpoint: string, fields: Record<string, unknown>) {
    if (busy) return false;
    const key = JSON.stringify([endpoint, fields]);
    if (pending.current?.key !== key) pending.current = { key, body: { ...fields, requestId: crypto.randomUUID(), expectedVersion: complaint.workVersion } };
    setBusy(true);
    setError('');
    try {
      const result = await api<{ complaint: Complaint }>(`/complaints/${complaint.complaintId}/${endpoint}`, { method: 'POST', body: JSON.stringify(pending.current.body) });
      setComplaint(result.complaint);
      pending.current = null;
      refresh();
      toast('Administrator update saved.');
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-title complaint-detail-title">
        <div>
          <span className="eyebrow muted">ADMINISTRATION / #{complaint.complaintId}</span>
          <h1>{complaint.title}</h1>
          <p>{complaint.departmentName || 'Unassigned'} · {complaint.category || 'General'}</p>
        </div>
        <StatusBadge status={complaint.status} />
      </div>

      <div className="task-detail-summary">
        <span className={`urgency-pill ${(complaint.urgencyLevel || 'LOW').toLowerCase()}`}>{complaint.urgencyLevel || 'MEDIUM'}</span>
        <SlaCountdown deadline={complaint.slaDeadline} resolved={isClosed} />
        <button className="text-link" disabled={busy} onClick={refresh}><RefreshCw size={14} />Refresh</button>
      </div>

      {error && <div className="work-error" role="alert"><p>{error}</p></div>}
      {complaint.escalation && <div className="work-review-note"><p><strong>Escalated (Level {complaint.escalationLevel})</strong> · {complaint.escalation.reason}</p></div>}

      <div className="complaint-detail-layout admin-detail-layout">
        <div className="complaint-detail-main">
          <DirectResolution initial={complaint} onResolved={v => { setComplaint(v); refresh(); }} disabled={busy} onBusy={setBusy} />
          <WorkRecord complaint={complaint} />
          {isClosed && (
            <div className="submission-success" role="status">
              <ShieldCheck size={24} />
              <div><strong>{complaint.status}</strong><p>{complaint.resolvedAt && formatDate(complaint.resolvedAt, true)}</p></div>
            </div>
          )}

          <section className="panel admin-panel">
            <div className="panel-heading"><h2>Issue Details</h2></div>
            <p className="admin-description">{complaint.description}</p>
            <div className="admin-facts">
              <div><span>Reported by</span><strong>{initial.citizen?.name || 'User'}</strong><small>{initial.citizen?.email} ({initial.citizen?.role})</small></div>
              <div><span>Submitted</span><strong>{formatDate(complaint.createdAt, true)}</strong></div>
              <div><span>Issue Type</span><strong>{complaint.category || 'General'}</strong></div>
            </div>
          </section>

          <section className="panel complaint-location-panel">
            <div className="panel-heading"><h2>Campus Location</h2><Building2 size={18} /></div>
            <p className="complaint-place">{complaint.location.label}</p>
          </section>
        </div>

        <aside className="complaint-detail-aside">
          {!isClosed && (
            <section className="panel admin-panel">
              <h2>Assign Department Staff</h2>
              <form className="assignment-form" onSubmit={e => { e.preventDefault(); void command('assign', { officerId: officer }).then(ok => { if (ok) setOfficer(''); }); }}>
                <select value={officer} onChange={e => setOfficer(e.target.value)} disabled={busy || !eligible.length} required>
                  <option value="">{eligible.length ? 'Select staff member' : 'No eligible staff in department'}</option>
                  {eligible.map(item => <option key={item.id} value={item.id}>{item.name} · {item.activeTasks} open</option>)}
                </select>
                <button className="btn btn-primary btn-small" disabled={busy || !officer}>Assign Staff</button>
              </form>
            </section>
          )}

          {!isClosed && (
            <section className="panel admin-panel">
              <h2>Administrator Controls</h2>
              <form className="admin-edit-form" onSubmit={e => { e.preventDefault(); void command('admin-update', { action, reason: reason.trim(), ...(action === 'PRIORITY' ? { priority } : action === 'DEPARTMENT' ? { departmentId: department } : {}) }).then(ok => { if (ok) setReason(''); }); }}>
                <select value={action} disabled={busy} onChange={e => setAction(e.target.value as any)}>
                  <option value="PRIORITY">Change priority</option>
                  <option value="DEPARTMENT">Change department</option>
                  <option value="ESCALATE">Escalate to Level 2</option>
                </select>
                {action === 'PRIORITY' && (
                  <select value={priority} required onChange={e => setPriority(e.target.value)}>
                    <option value="">Choose priority</option>
                    {['HIGH', 'MEDIUM', 'LOW'].map(v => <option key={v}>{v}</option>)}
                  </select>
                )}
                {action === 'DEPARTMENT' && (
                  <select value={department} required onChange={e => setDepartment(e.target.value)}>
                    <option value="">Choose department</option>
                    {config?.departments.map(item => <option value={item._id} key={item._id}>{item.name}</option>)}
                  </select>
                )}
                <textarea rows={3} value={reason} required minLength={5} maxLength={1000} placeholder="Reason..." onChange={e => setReason(e.target.value)} />
                <button className="btn btn-secondary btn-small" disabled={busy || reason.trim().length < 5}>Save update</button>
              </form>
            </section>
          )}
          <TaskHistory complaint={complaint} />
        </aside>
      </div>
    </>
  );
}

export default function AdminComplaintDetail() {
  const { id } = useParams();
  const resource = useResource<AdminDetail>(`/admin/complaints/${encodeURIComponent(id || '')}`, { pollMs: 3000 });
  const config = useResource<AdminConfig>('/admin/config', { pollMs: 5000 });
  return (
    <>
      <Link className="back-link report-back" to="/admin/complaints"><ArrowLeft size={15} />Back to all issues</Link>
      {resource.error && <ErrorPanel message={resource.error} retry={resource.refresh} />}
      {resource.loading ? <Spinner label="Loading issue…" /> : resource.data && (
        <DetailBody key={resource.data.complaint.id} initial={resource.data} config={config.data} refresh={resource.refresh} />
      )}
    </>
  );
}
