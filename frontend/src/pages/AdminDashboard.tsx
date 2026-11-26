import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, RefreshCw, ShieldAlert } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
import { ErrorPanel, Spinner, useToast } from '../components/ui';
import { WorkflowBoard } from '../components/WorkflowBoard';
import { DemoShowcase } from '../components/DemoShowcase';
import { Breakdown, TrendChart } from '../components/AdminCharts';
import type { AdminConfig, Analytics } from '../types/admin';

interface UnansweredData {
  unanswered: { _id: string; question: string; userRole: string; createdAt: string }[];
  topQuestions: { question: string; count: number }[];
}

export default function AdminDashboard() {
  const [days, setDays] = useState(30);
  const toast = useToast();
  const resource = useResource<Analytics>(`/analytics/overview?days=${days}`, { pollMs: 5000 });
  const unanswered = useResource<UnansweredData>('/chat/admin/unanswered', { pollMs: 10000 });
  const indexStatus = useResource<{ publishedArticles: number; indexedChunks: number }>('/knowledge/index-status', { pollMs: 10000 });
  useEffect(() => { window.addEventListener('shinrai:demo-loaded', resource.refresh); return () => window.removeEventListener('shinrai:demo-loaded', resource.refresh); }, [resource.refresh]);
  const config = useResource<AdminConfig>('/admin/config');
  const data = resource.data;

  function departmentFilter(name: string) {
    if (name === 'Unassigned') return 'department=unassigned';
    const id = config.data?.departments.find(item => item.name === name)?._id;
    return id ? `department=${id}` : null;
  }

  async function reindexKb() {
    const res = await api<{ articles: number; totalChunks: number }>('/knowledge/reindex', { method: 'POST', body: '{}' });
    toast(`Re-indexed ${res.articles} articles into ${res.totalChunks} RAG chunks.`);
    indexStatus.refresh();
  }

  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow muted">UNIVERSITY ADMINISTRATION</span>
          <h1>Campus Operations &amp; Analytics</h1>
          <p>Monitor issue SLAs, escalations, mentor routing, and Knowledge Base coverage.</p>
        </div>
        <button className="btn btn-secondary btn-small" onClick={resource.refresh} disabled={resource.fetching}>
          <RefreshCw size={15} />Refresh
        </button>
      </div>

      <div className="release-links staff-actions">
        <Link className="btn btn-primary btn-small" to="/admin/directory">Users &amp; Mentors</Link>
        <Link to="/admin/complaints">All Issues</Link>
        <Link to="/admin/verification">FAQ Suggestions</Link>
        <Link to="/help">Manage Knowledge Base</Link>
        <Link to="/lost-found">Moderate Lost &amp; Found</Link>
      </div>

      <WorkflowBoard />
      <DemoShowcase />

      {resource.error && <ErrorPanel message={resource.error} retry={resource.refresh} />}
      {resource.loading ? <Spinner label="Loading analytics…" /> : data && (
        <>
          <div className="admin-metrics">
            {[
              ['Total issues', data.stats.total, 'Independent campus tickets', '/admin/complaints'],
              ['Open issues', data.stats.open, 'Active workflow items', '/admin/complaints?status=OPEN'],
              ['Solved / Closed', data.stats.resolved, 'Completed resolutions', '/admin/complaints?status=CLOSED'],
              ['Escalated', data.stats.escalated ?? 0, 'Head or Admin escalations', '/admin/complaints?escalated=true'],
              ['Avg resolution', data.stats.averageResolutionHours === null ? '—' : `${data.stats.averageResolutionHours} h`, `${data.stats.resolutionSample} closures`, ''],
              ['SLA compliance', data.stats.slaCompliance === null ? '—' : `${data.stats.slaCompliance}%`, `${data.stats.slaMet} on time / ${data.stats.slaEligible} eligible`, '/admin/sla'],
            ].map(([label, value, note, href]) => (
              <article className="stat-card" key={label}>
                <div><span>{label}</span></div>
                <strong>{value}</strong>
                <small>{note}</small>
                {href && <Link className="metric-link" to={String(href)} aria-label={`View ${label}`}><ArrowRight size={16} /></Link>}
              </article>
            ))}
          </div>

          <div className="admin-attention">
            <Link to="/admin/verification"><BookOpen size={23} /><span><strong>FAQ Suggestions</strong><small>Publish solved issues into Knowledge Base</small></span><ArrowRight size={19} /></Link>
            <Link to="/admin/complaints?sla=breached&sort=sla"><span className="attention-number">{data.stats.breached}</span><span><strong>Open SLA breaches</strong><small>Review overdue tickets</small></span><ArrowRight size={19} /></Link>
          </div>

          <section className="panel admin-panel">
            <div className="panel-heading">
              <div><span className="eyebrow muted">TREND</span><h2>Issue activity</h2></div>
              <select aria-label="Trend period" value={days} onChange={e => setDays(Number(e.target.value))}>
                {[7, 30, 90].map(count => <option value={count} key={count}>Last {count} days</option>)}
              </select>
            </div>
            <TrendChart rows={data.trend} />
          </section>

          <div className="admin-chart-grid">
            <Breakdown title="By issue type" rows={data.categories} filter={name => `category=${encodeURIComponent(name)}`} />
            <Breakdown title="By department" rows={data.departments} filter={departmentFilter} />
            <Breakdown title="By priority" rows={data.priorities} filter={name => ['HIGH', 'MEDIUM', 'LOW'].includes(name) ? `priority=${name}` : null} />
            <Breakdown title="By status" rows={data.statuses} filter={name => `status=${name}`} />
          </div>

          <section className="panel admin-panel" style={{ marginTop: '1rem' }}>
            <div className="panel-heading">
              <div><span className="eyebrow muted">RAG KNOWLEDGE INDEX</span><h2>Campus Assistant &amp; Unanswered Questions</h2></div>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => void reindexKb()}>
                Re-index KB ({indexStatus.data?.indexedChunks ?? 0} chunks)
              </button>
            </div>
            {unanswered.data?.unanswered.length ? (
              <div style={{ display: 'grid', gap: '0.5rem' }}>
                <p className="muted" style={{ fontSize: '0.85rem' }}>Questions the chatbot couldn’t answer from the Knowledge Base (write articles for these):</p>
                {unanswered.data.unanswered.slice(0, 10).map(q => (
                  <div key={q._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.45rem 0', borderBottom: '1px solid #f1f5f9' }}>
                    <span><ShieldAlert size={14} style={{ marginRight: '0.35rem' }} />{q.question}</span>
                    <small className="muted">{q.userRole}</small>
                  </div>
                ))}
              </div>
            ) : <p className="muted">No unanswered chatbot questions recorded yet.</p>}
          </section>
        </>
      )}
    </>
  );
}
