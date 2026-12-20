import { useState, type FormEvent } from 'react';
import { Building2, RefreshCw, Search, ShieldCheck, Users } from 'lucide-react';
import { TeamManagement } from '../components/TeamManagement';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { roleLabel, type Summary } from '../types';

export default function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const resource = useResource<Summary>('/admin/summary', { pollMs: 5000 });
  const [tab, setTab] = useState<'accounts' | 'departments'>('accounts');
  const [search, setSearch] = useState('');
  const [csv, setCsv] = useState('');
  const [importResult, setImportResult] = useState<{ updated: number; errors: string[] } | null>(null);

  const data = resource.data;

  async function importMentors(e: FormEvent) {
    e.preventDefault();
    const res = await api<{ updated: number; errors: string[] }>('/admin/mentors/import', {
      method: 'POST',
      body: JSON.stringify({ csv }),
    });
    setImportResult(res);
    toast(`Mapped ${res.updated} student(s) to mentors.`);
  }

  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow muted">UNIVERSITY DIRECTORY &amp; MENTOR MAPPING</span>
          <h1>Users &amp; Mentors<span className="title-period">.</span></h1>
          <p>Provision mentors, department staff, and admins, and bulk-map students to mentors.</p>
        </div>
        <button className="btn btn-secondary btn-small" onClick={resource.refresh} disabled={resource.loading}>
          <RefreshCw size={15} className={resource.loading ? 'spin' : ''} />Refresh
        </button>
      </div>

      {user?.role === 'ADMIN' && <TeamManagement />}

      <section className="panel" style={{ padding: '1rem', marginBottom: '1rem' }}>
        <h3>Bulk Import Student → Mentor Mapping (CSV)</h3>
        <p className="muted" style={{ fontSize: '0.85rem', marginBottom: '0.5rem' }}>Paste CSV lines: <code>studentEmail,mentorEmail</code></p>
        <form onSubmit={importMentors} style={{ display: 'grid', gap: '0.5rem' }}>
          <textarea rows={3} value={csv} onChange={e => setCsv(e.target.value)} placeholder="student@manavrachna.demo,mentor@manavrachna.demo" required />
          <button type="submit" className="btn btn-primary btn-small" style={{ justifySelf: 'start' }}>Import Mentor Mapping</button>
        </form>
        {importResult && (
          <p style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
            Updated: <strong>{importResult.updated}</strong>. {importResult.errors.length > 0 && `Errors: ${importResult.errors.join('; ')}`}
          </p>
        )}
      </section>

      {resource.loading ? <Spinner label="Loading directory…" /> : resource.error ? <ErrorPanel message={resource.error} retry={resource.refresh} /> : data && (
        <>
          <div className="stats-grid">
            {[
              { label: 'Students', value: data.stats?.students, icon: Users, color: 'purple' },
              { label: 'Faculty', value: data.stats?.faculty, icon: Users, color: 'blue' },
              { label: 'Mentors', value: data.stats?.mentors, icon: ShieldCheck, color: 'green' },
              { label: 'Departments', value: data.stats?.departments, icon: Building2, color: 'pink' },
            ].map(({ label, value, icon: Icon, color }) => (
              <article className="stat-card" key={label}>
                <div><span>{label}</span><span className={`stat-icon ${color}`}><Icon size={18} /></span></div>
                <strong>{value ?? '—'}</strong>
              </article>
            ))}
          </div>

          <section className="panel workspace-panel" style={{ marginTop: '1rem' }}>
            <div className="directory-toolbar">
              <div className="tabs">
                <button className={tab === 'accounts' ? 'selected' : ''} onClick={() => setTab('accounts')}>Accounts</button>
                <button className={tab === 'departments' ? 'selected' : ''} onClick={() => setTab('departments')}>Departments</button>
              </div>
              <div className="search-input"><Search size={15} /><input aria-label="Search directory" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} /></div>
            </div>

            {tab === 'accounts' ? (
              <div className="table-scroll">
                <table>
                  <thead><tr><th>MEMBER</th><th>ROLE</th><th>EMAIL</th></tr></thead>
                  <tbody>
                    {data.users?.filter(a => `${a.name} ${a.email} ${a.role}`.toLowerCase().includes(search.toLowerCase())).map(a => (
                      <tr key={a.id}>
                        <td><strong>{a.name}</strong></td>
                        <td><span className={`role-badge ${a.role.toLowerCase()}`}>{roleLabel(a.role)}</span></td>
                        <td>{a.email}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="department-list">
                {data.departments?.filter(d => d.name.toLowerCase().includes(search.toLowerCase())).map(d => (
                  <div key={d._id}><Building2 size={18} /><strong>{d.name}</strong><small>{d.officeLocation || d.code}</small></div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
