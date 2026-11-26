import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { ErrorPanel, Spinner, useToast } from './ui';
interface TeamMember { id: string; user: { name: string; email: string }; department: { _id: string; name: string }; designation: string; active: boolean; updatedAt: string; openTasks: number }
export function TeamManagement() {
  const [params] = useSearchParams();
  const team = useResource<{ officers: TeamMember[] }>('/admin/team', { pollMs: 3000 });
  const departments = useResource<{ departments: { _id: string; name: string }[] }>('/departments');
  const [mode, setMode] = useState('NEW'); const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [department, setDepartment] = useState(params.get('department') || ''); const [designation, setDesignation] = useState('Field Officer');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [receipt, setReceipt] = useState(''); const toast = useToast();
  async function create() {
    if (busy) return; setBusy(true); setError(''); setReceipt('');
    try {
      await api('/officers', { method: 'POST', body: JSON.stringify({ accountMode: mode, email, departmentId: department, designation, ...(mode === 'NEW' ? { name, password } : {}) }) });
      setReceipt(`${email.trim()}: officer access is ready. ${mode === 'EXISTING' ? 'They keep their existing password and must sign in again.' : 'Share the initial password you set with the officer.'} The same login opens Citizen and Officer workspaces.`);
      setName(''); setEmail(''); setPassword(''); team.refresh(); toast('Officer account ready.');
    } catch (failure) { setError((failure as Error).message); team.refresh(); } finally { setBusy(false); }
  }
  return <section className="panel admin-panel team-management" id="add-officer">
    <div className="panel-heading"><div><span className="eyebrow muted">ADMINISTER YOUR TEAM</span><h2>Add officer</h2></div><Link className="text-link" to="/admin/assignments">Assign a complaint</Link></div>
    <p className="work-help">Create an officer login or grant access to an existing citizen. Officers keep a personal Citizen workspace. Their department controls intake and assignment eligibility.</p>
    {departments.error && <ErrorPanel message={departments.error} retry={departments.refresh} />}
    {error && <p className="work-error" role="alert">{error}</p>}{receipt && <p className="officer-created" role="status">{receipt}</p>}
    <form className="team-form" onSubmit={event => { event.preventDefault(); void create(); }}>
      <label>Account type<select aria-label="Officer account type" value={mode} onChange={event => { setMode(event.target.value); setPassword(''); setError(''); }} disabled={busy}><option value="NEW">New officer account</option><option value="EXISTING">Existing citizen</option></select></label>
      {mode === 'NEW' && <label>Name<input aria-label="New officer name" value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={80} disabled={busy} /></label>}
      <label>Email<input aria-label="New officer email" type="email" value={email} onChange={event => setEmail(event.target.value)} maxLength={200} required disabled={busy} /></label>
      {mode === 'NEW' && <label>Initial password<input aria-label="New officer password" type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} minLength={12} maxLength={128} required disabled={busy} /><small>At least 12 characters</small></label>}
      <label>Role / designation<input aria-label="New officer role" value={designation} onChange={event => setDesignation(event.target.value)} minLength={2} maxLength={80} required disabled={busy} /></label>
      <label>Department<select aria-label="New officer department" required value={department} onChange={event => setDepartment(event.target.value)} disabled={busy || departments.loading}><option value="">Choose department</option>{departments.data?.departments.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
      <button className="btn btn-primary btn-small" disabled={busy || !departments.data}>{busy ? 'Saving officer?' : mode === 'NEW' ? 'Create officer' : 'Grant officer access'}</button>
    </form>
    {team.error && <ErrorPanel message={team.error} retry={team.refresh} />}{team.loading ? <Spinner label="Loading officers?" /> : <div className="table-scroll"><table><thead><tr><th>Officer</th><th>Role</th><th>Department</th><th>Open tasks</th><th>Officer access</th></tr></thead><tbody>{team.data?.officers.map(item => <tr key={item.id}><td>{item.user?.name}<small className="team-email">{item.user?.email}</small></td><td>{item.designation}</td><td>{item.department?.name}</td><td>{item.openTasks}</td><td><button className="text-link" disabled={busy || item.active && item.openTasks > 0} onClick={() => {
      setBusy(true); setError(''); void api(`/officers/${item.id}`, { method: 'PATCH', body: JSON.stringify({ departmentId: item.department._id, active: !item.active, expectedUpdatedAt: item.updatedAt }) }).then(() => team.refresh()).catch(failure => setError((failure as Error).message)).finally(() => setBusy(false));
    }}>{item.active ? 'Deactivate' : 'Activate'}</button></td></tr>)}</tbody></table>{team.data && !team.data.officers.length && <p className="empty-search">No officers yet. Add the first officer above.</p>}</div>}
    <p className="work-help">Deactivating officer access keeps personal reporting available. Open tasks must be completed or reassigned first. Public registration cannot create an administrator or grant officer access.</p>
  </section>;
}
