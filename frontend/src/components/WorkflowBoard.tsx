import { useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { AssignmentCard, type AvailableOfficer } from '../pages/AdminAssignments';
import { ErrorPanel, Spinner } from './ui';
import type { ComplaintList } from '../types/complaints';
interface WorkflowData extends ComplaintList { counts: Record<string, number>; officers: AvailableOfficer[] }
export function WorkflowBoard() {
  const [view, setView] = useState('unassigned'); const [page, setPage] = useState(1); const [search, setSearch] = useState(''); const [filter, setFilter] = useState('');
  const data = useResource<WorkflowData>(`/admin/workflow?view=${view}&page=${page}&search=${encodeURIComponent(filter)}`, { pollMs: 3000 });
  return <section className="panel workflow-board"><div className="panel-heading"><div><span className="eyebrow muted">REPORT TO RESOLUTION</span><h2>Complaint workflow</h2></div><button className="text-link" onClick={data.refresh}><RefreshCw size={15} />Refresh workflow</button></div>
    <div className="tabs workflow-tabs" role="group" aria-label="Complaint workflow sections">{[['unassigned', 'Unassigned / Pending'], ['assigned', 'Assigned / In progress'], ['resolved', 'Resolved / Closed']].map(([key, label]) => <button key={key} aria-pressed={view === key} onClick={() => { setView(key); setPage(1); }}>{label} <span>{data.data?.counts[key] ?? ''}</span></button>)}</div>
    <form className="work-filters" onSubmit={event => { event.preventDefault(); setFilter(search.trim()); setPage(1); }}><div className="search-input"><Search size={16} /><input aria-label="Search workflow complaints" value={search} onChange={event => setSearch(event.target.value)} placeholder="Complaint ID, title or location" maxLength={100} /></div><button className="btn btn-secondary btn-small">Find complaint</button></form>
    <p className="work-help">New reports appear before analysis completes. Updates arrive automatically every 3 seconds while this page is visible.</p>
    {data.error && <ErrorPanel message={data.error} retry={data.refresh} />}{data.loading ? <Spinner /> : data.data && <>{data.data.complaints.length ? <div className="task-cards">{data.data.complaints.map(item => <AssignmentCard key={item.id} complaint={item} officers={data.data!.officers} refresh={data.refresh} />)}</div> : <p className="empty-search">No complaints in this section match your search.</p>}
    {data.data.pages > 1 && <div className="work-pagination"><button className="btn btn-secondary btn-small" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page} of {data.data.pages}</span><button className="btn btn-secondary btn-small" disabled={page >= data.data.pages} onClick={() => setPage(value => value + 1)}>Next</button></div>}</>}
  </section>;
}
