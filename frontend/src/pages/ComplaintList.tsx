import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Filter, Plus, Search, X } from 'lucide-react';
import { ComplaintCards, EmptyComplaints } from '../components/Complaints';
import { ErrorPanel, Spinner } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useResource } from '../hooks/useResource';
import { STATUSES, statusLabel, type ComplaintList as ListData } from '../types/complaints';

export default function ComplaintList() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  useEffect(() => { setSearch(params.get('search') || ''); }, [params]);
  const { data, loading, error, refresh } = useResource<ListData>(`/complaints?${params.toString()}`, { pollMs: 3000 });
  const base = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty' : '/student';

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  }
  function submit(event: FormEvent) { event.preventDefault(); update('search', search.trim()); }
  const filtered = Boolean(params.get('search') || params.get('status'));

  return (
    <>
      <div className="page-title">
        <div><span className="eyebrow muted">CAMPUS TICKETS</span><h1>My issues<span className="title-period">.</span></h1><p>Track mentor reviews, department progress, and resolutions.</p></div>
        <Link className="btn btn-primary" to={`${base}/report`}><Plus size={17} />Report new issue</Link>
      </div>
      <section className="panel complaint-list-panel">
        <div className="complaint-filters">
          <form className="complaint-search" onSubmit={submit}>
            <Search size={17} />
            <input aria-label="Search issues" placeholder="Search by issue, ID, or block…" value={search} onChange={e => setSearch(e.target.value)} maxLength={100} />
            <button type="submit" className="btn btn-secondary btn-small">Search</button>
          </form>
          <div className="filter-selects">
            <Filter size={16} />
            <select aria-label="Filter by status" value={params.get('status') || ''} onChange={e => update('status', e.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}
            </select>
            <select aria-label="Sort issues" value={params.get('sort') || 'newest'} onChange={e => update('sort', e.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
        </div>
        {filtered && <div className="active-filters"><span>Filtered results</span><button onClick={() => { setParams({}); setSearch(''); }}><X size={13} />Clear filters</button></div>}
        {loading ? <Spinner label="Loading your issues…" /> : error ? <div className="panel-error"><ErrorPanel message={error} retry={refresh} /></div> : data && (
          <>
            {data.complaints.length ? <ComplaintCards complaints={data.complaints} /> : <EmptyComplaints filtered={filtered || data.page > 1} />}
            <div className="complaint-pagination">
              <span>{data.total} {data.total === 1 ? 'issue' : 'issues'}{data.pages > 0 && ` · Page ${data.page} of ${data.pages}`}</span>
              <div>
                <button className="btn btn-secondary btn-small" disabled={data.page <= 1} onClick={() => update('page', String(data.page - 1))}><ArrowLeft size={14} />Previous</button>
                <button className="btn btn-secondary btn-small" disabled={data.page >= data.pages} onClick={() => update('page', String(data.page + 1))}>Next<ArrowRight size={14} /></button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
