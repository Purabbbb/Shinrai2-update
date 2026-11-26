import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Leaf, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { ReportCard } from '../../components/community/ReportCard';
import { CommunityError, EmptyCommunity, Pagination, SkeletonFeed, usePullRefresh } from '../../components/community/Common';
import type { PublicFeed } from '../../types/community';
import { universityConfig } from '../../universityConfig';

export default function CommunityFeed({ grievances = false }: { grievances?: boolean }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const data = useResource<PublicFeed>(`/community/reports?${params}`, { pollMs: 3000 });
  const pull = usePullRefresh(data.refresh);

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    value ? next.set(key, value) : next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next);
  }

  const reportBase = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty/report' : '/student/report';

  return (
    <div className="cm-feed-page" {...pull.handlers}>
      <section className="cm-welcome">
        <div>
          <span className="cm-eyebrow"><span />{universityConfig.name.toUpperCase()}</span>
          <h1>Campus Feed</h1>
          <p>University-only visibility. Reporter names and confidential issues are never shown here.</p>
        </div>
        <Link className="cm-button" to={reportBase}>Report an issue <ArrowRight size={17} /></Link>
      </section>

      <div className="cm-feed-layout">
        <section className="cm-feed-column">
          <form className="cm-search-row" onSubmit={e => { e.preventDefault(); update('search', search.trim()); }}>
            <label className="cm-search">
              <Search size={19} />
              <input aria-label="Search campus issues" placeholder="Search issues, blocks, or tags" value={search} maxLength={100} onChange={e => setSearch(e.target.value)} />
              <button type="submit" aria-label="Search"><ArrowRight size={18} /></button>
            </label>
            <button type="button" className="cm-icon" onClick={data.refresh} aria-label="Refresh feed">
              <RefreshCw size={18} className={data.fetching && !data.loading ? 'spin' : ''} />
            </button>
          </form>

          <div className="cm-filter-chips" aria-label="Status filters">
            {[['', 'All'], ['PENDING', 'Pending'], ['ASSIGNED', 'Accepted'], ['IN_PROGRESS', 'In progress'], ['RESOLVED', 'Solved']].map(([value, label]) => (
              <button key={value} aria-pressed={(params.get('status') || '') === value} onClick={() => update('status', value)}>{label}</button>
            ))}
          </div>

          <div className="cm-section-heading">
            <h2>{grievances ? 'Campus Issues' : 'Recent Campus Updates'}</h2>
            <span>{data.data ? `${data.data.total} issues` : 'Loading...'}</span>
          </div>

          <CommunityError error={data.error} retry={data.refresh} />
          {data.loading ? <SkeletonFeed /> : data.data && (
            <>
              {data.data.reports.length ? (
                <div className="cm-report-list">
                  {data.data.reports.map(report => <ReportCard key={report.id} report={report} refresh={data.refresh} />)}
                </div>
              ) : (
                <EmptyCommunity title="No campus issues found." text="Try clearing filters or check the Help Center." />
              )}
              <Pagination page={data.data.page} pages={data.data.pages} change={value => { update('page', String(value)); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
            </>
          )}
        </section>

        <aside className="cm-community-rail">
          <section className="cm-card cm-rail-intro">
            <span className="cm-empty-icon"><Leaf size={27} /></span>
            <h2>Quick Campus Links</h2>
            <p>Check the Knowledge Base or Lost &amp; Found before raising a ticket.</p>
            <Link className="cm-button" to="/help">Open Help Center <ArrowRight size={17} /></Link>
          </section>
          <span className="cm-rail-footer">{universityConfig.shortName} Campus Helpdesk</span>
        </aside>
      </div>
    </div>
  );
}
