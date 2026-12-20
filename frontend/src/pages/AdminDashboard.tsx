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

interface AiFeedbackData {
  totalAnalyzed: number;
  totalOverrides: number;
  overallAgreementRate: number;
  mostOverriddenCategories: { category: string; total: number; overridden: number; agreementRate: number }[];
  confusionPairs: { pair: string; count: number }[];
}

interface HotspotsData {
  windowDays: number;
  baselineDays: number;
  spikes: { blockName: string; category: string; recentCount: number; baselineAverage: number; multiplier: number }[];
  topActivity: { blockName: string; category: string; recentCount: number; baselineAverage: number; multiplier: number; isSpike: boolean }[];
}

export default function AdminDashboard() {
  const [days, setDays] = useState(30);
  const toast = useToast();
  const resource = useResource<Analytics>(`/analytics/overview?days=${days}`, { pollMs: 5000 });
  const unanswered = useResource<UnansweredData>('/chat/admin/unanswered', { pollMs: 10000 });
  const indexStatus = useResource<{ publishedArticles: number; indexedChunks: number }>('/knowledge/index-status', { pollMs: 10000 });
  const aiFeedback = useResource<AiFeedbackData>('/admin/ai-feedback', { pollMs: 15000 });
  const hotspots = useResource<HotspotsData>('/admin/hotspots', { pollMs: 15000 });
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

          <div className="admin-chart-grid" style={{ marginTop: '1rem' }}>
            <section className="panel admin-panel">
              <div className="panel-heading">
                <div><span className="eyebrow muted">AI TRIAGE FEEDBACK</span><h2>Agreement &amp; Overrides</h2></div>
                <strong style={{ fontSize: '1.1rem' }}>{aiFeedback.data ? `${aiFeedback.data.overallAgreementRate}%` : '—'}</strong>
              </div>
              {aiFeedback.data ? (
                <div style={{ display: 'grid', gap: '0.6rem', padding: '0 1.25rem 1.25rem' }}>
                  <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>
                    {aiFeedback.data.totalAnalyzed} analyzed tickets · {aiFeedback.data.totalOverrides} recorded overrides
                  </p>
                  {aiFeedback.data.confusionPairs.length ? (
                    <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.85rem' }}>
                      {aiFeedback.data.confusionPairs.slice(0, 5).map(item => (
                        <li key={item.pair}>{item.pair} ({item.count})</li>
                      ))}
                    </ul>
                  ) : <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>No category or priority overrides recorded yet.</p>}
                </div>
              ) : <p className="muted" style={{ padding: '0 1.25rem 1.25rem' }}>Loading AI feedback…</p>}
            </section>

            <section className="panel admin-panel">
              <div className="panel-heading">
                <div><span className="eyebrow muted">CAMPUS HOTSPOTS</span><h2>Block + Category Spikes</h2></div>
                <span className="mru-count-pill">{hotspots.data ? `${hotspots.data.spikes.length} spikes` : '—'}</span>
              </div>
              {hotspots.data ? (
                <div style={{ display: 'grid', gap: '0.5rem', padding: '0 1.25rem 1.25rem' }}>
                  {hotspots.data.spikes.length ? hotspots.data.spikes.map(s => (
                    <div key={`${s.blockName}-${s.category}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem', padding: '0.4rem 0', borderBottom: '1px solid #f1f5f9' }}>
                      <span><strong>{s.blockName}</strong> · {s.category}</span>
                      <span className="mru-status-pill status-escalated">{s.recentCount} ({s.multiplier}x baseline)</span>
                    </div>
                  )) : <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>No 3x+ spikes detected in the last {hotspots.data.windowDays} days.</p>}
                </div>
              ) : <p className="muted" style={{ padding: '0 1.25rem 1.25rem' }}>Checking hotspots…</p>}
            </section>
          </div>
        </>
      )}
    </>
  );
}
