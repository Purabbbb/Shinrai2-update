import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import { useToast } from '../components/ui';
import { api } from '../services/api';
import { formatDate, statusLabel, type Complaint, type IssueType } from '../types/complaints';
import type { Department } from '../types';

export default function MentorDashboard() {
  const toast = useToast();
  const [issues, setIssues] = useState<Complaint[]>([]);
  const [view, setView] = useState<'pending' | 'all'>('pending');
  const [issueTypes, setIssueTypes] = useState<IssueType[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [deptId, setDeptId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');

  async function load() {
    const [qRes, tRes, dRes] = await Promise.all([
      api<{ complaints: Complaint[] }>(`/mentor/queue?view=${view}`),
      api<{ issueTypes: IssueType[] }>('/issue-types'),
      api<{ departments: Department[] }>('/departments'),
    ]);
    setIssues(qRes.complaints);
    setIssueTypes(tRes.issueTypes);
    setDepartments(dRes.departments);
  }

  useEffect(() => { void load(); }, [view]);

  async function act(issue: Complaint, action: 'FORWARD' | 'RETURN' | 'REJECT' | 'ESCALATE') {
    await api(`/mentor/issues/${issue.complaintId}/action`, {
      method: 'POST',
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        expectedVersion: issue.workVersion,
        action,
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(action === 'FORWARD' && deptId ? { departmentId: deptId } : {}),
        ...(action === 'FORWARD' && typeId ? { issueTypeId: typeId } : {}),
        ...(action === 'FORWARD' ? { priority } : {}),
      }),
    });
    toast(`Issue ${issue.complaintId} updated (${action.toLowerCase()}).`);
    setActiveId(null);
    setNote('');
    await load();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1>Mentor Review Queue</h1>
          <p className="muted">Review mentee issues, refine routing if needed, or return for more details.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className={`btn ${view === 'pending' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('pending')}>Pending Review</button>
          <button type="button" className={`btn ${view === 'all' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setView('all')}>All Mentee Issues</button>
        </div>
      </div>

      {issues.length === 0 ? (
        <div className="panel" style={{ padding: '2rem', textAlign: 'center' }}>
          <p className="muted">No {view === 'pending' ? 'pending' : ''} mentee issues right now.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '0.85rem' }}>
          {issues.map(item => (
            <div key={item.id} className="panel" style={{ padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <span className="eyebrow">{item.complaintId} · {item.category}</span>
                  <h3 style={{ margin: '0.2rem 0' }}>{item.title}</h3>
                  <p className="muted" style={{ fontSize: '0.85rem' }}>
                    Student: {item.studentName || 'Student'} · {item.location?.label} · {formatDate(item.createdAt, true)}
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span className="phase-badge"><span />{statusLabel(item.status)}</span>
                  <Link to={`/mentor/complaints/${item.complaintId}`} className="btn btn-secondary btn-small">Details</Link>
                </div>
              </div>
              <p style={{ margin: '0.5rem 0', fontSize: '0.92rem' }}>{item.description}</p>

              {item.status === 'PENDING_MENTOR' && (
                activeId === item.id ? (
                  <div style={{ marginTop: '0.75rem', padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', display: 'grid', gap: '0.6rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.5rem' }}>
                      <select value={typeId} onChange={e => setTypeId(e.target.value)}>
                        <option value="">Keep type ({item.category})</option>
                        {issueTypes.map(t => <option key={t._id} value={t._id}>{t.name}</option>)}
                      </select>
                      <select value={deptId} onChange={e => setDeptId(e.target.value)}>
                        <option value="">Keep dept ({item.departmentName || 'Default'})</option>
                        {departments.map(d => <option key={d._id} value={d._id}>{d.name}</option>)}
                      </select>
                      <select value={priority} onChange={e => setPriority(e.target.value as any)}>
                        <option value="LOW">Low Priority</option>
                        <option value="MEDIUM">Medium Priority</option>
                        <option value="HIGH">High Priority</option>
                      </select>
                    </div>
                    <textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional note for forward, or required reason for return/reject/escalate..." />
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-primary btn-small" onClick={() => void act(item, 'FORWARD')}><CheckCircle2 size={14} /> Forward to Dept</button>
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void act(item, 'RETURN')}><RotateCcw size={14} /> Return to Student</button>
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void act(item, 'ESCALATE')}><ShieldAlert size={14} /> Escalate</button>
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void act(item, 'REJECT')}><XCircle size={14} /> Reject</button>
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => setActiveId(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="btn btn-primary btn-small" onClick={() => { setActiveId(item.id); setDeptId(item.departmentId || ''); setTypeId(item.issueTypeId || ''); setPriority((item.urgencyLevel as any) || 'MEDIUM'); }}>
                    Review &amp; Take Action
                  </button>
                )
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
