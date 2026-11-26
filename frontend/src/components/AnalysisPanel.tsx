import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, CheckCircle2, ChevronDown, CopyCheck, GitMerge, Info, Loader2, MapPin, RefreshCw, ShieldCheck, Sparkles, Users, X } from 'lucide-react';
import { api, ApiError } from '../services/api';
import { useToast } from './ui';
import { formatDate, statusLabel, type Complaint, type RelatedReport } from '../types/complaints';

export function AnalysisPanel({ complaint, onChange }: { complaint: Complaint; onChange: (complaint: Complaint) => void }) {
  const analysis = complaint.aiAnalysis;
  const [reports, setReports] = useState<RelatedReport[]>([]); const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(''); const [preview, setPreview] = useState<RelatedReport | null>(null); const [revision, setRevision] = useState(0);
  const canAssociate = complaint.analysisState === 'COMPLETE' && complaint.status === 'AI_ANALYZED' && !complaint.parentComplaintId && !complaint.duplicateGroup;
  const toast = useToast();
  const dialog = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!preview) return;
    const previous = opener.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') { setPreview(null); return; }
      if (event.key !== 'Tab') return;
      const elements = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') || []);
      const first = elements[0], last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    document.addEventListener('keydown', keyboard);
    return () => { document.removeEventListener('keydown', keyboard); document.body.style.overflow = overflow; previous?.focus({ preventScroll: true }); };
  }, [preview]);
  useEffect(() => {
    if (!analysis || !canAssociate) return;
    let active = true; setLoading(true); setLoadError(''); setReports([]);
    api<{ reports: RelatedReport[] }>(`/complaints/${complaint.complaintId}/similar`).then(result => { if (active) setReports(result.reports); })
      .catch(failure => { if (active) setLoadError((failure as Error).message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [complaint.complaintId, complaint.analyzedAt, canAssociate, revision, analysis]);
  async function associate(report: RelatedReport) {
    if (busy) return;
    setBusy(report.id); setError('');
    try {
      const result = await api<{ complaint: Complaint }>(`/complaints/${complaint.complaintId}/upvote`, { method: 'POST', body: JSON.stringify({ parentComplaintId: report.complaintId }) });
      setPreview(null); onChange(result.complaint); toast(`Your report is associated with #${report.complaintId}.`);
    } catch (failure) {
      setPreview(null); setError((failure as Error).message);
      if (failure instanceof ApiError && failure.status === 409) setRevision(value => value + 1);
    }
    finally { setBusy(''); }
  }
  if (!analysis) return <section className="panel analysis-pending"><Sparkles size={24} /><div><h2>{complaint.analysisState === 'FAILED' ? 'Your report is saved. Analysis needs another try.' : 'Your report is ready for analysis.'}</h2><p>{complaint.analysisError || 'Identify the issue, estimate priority, and check for nearby similar reports.'}</p></div><Link className="btn btn-primary btn-small" to={`/citizen/complaints/${complaint.complaintId}/analysis`}>{complaint.analysisState === 'FAILED' ? 'Retry analysis' : 'View analysis'}<ArrowRight size={15} /></Link></section>;
  return <div className="analysis-results">
    <section className="panel analysis-result-panel"><div className="panel-heading"><div><span className="eyebrow muted">A CLEARER PICTURE</span><h2>AI analysis result</h2></div><span className="analysis-method"><Sparkles size={13} />Prototype · Text rules</span></div>
      <div className="analysis-metrics"><div><span>Identified issue</span><strong>{analysis.category}</strong><small>{analysis.source === 'text_rules' ? 'Based on your description' : analysis.source === 'citizen_hint' ? 'Using your category selection' : 'Needs human review'}</small></div><div><span>Rule-match confidence</span><strong>{Math.round(analysis.confidence * 100)}<i>%</i></strong><small>Rule support, not model accuracy</small></div><div><span>Nearby similar reports</span><strong>{analysis.similarCount}</strong><small>Found during analysis using text and distance</small></div></div>
      <div className="urgency-result"><div><span>Urgency score</span><strong>{analysis.urgency.score.toFixed(2)} <span className={`urgency-pill ${analysis.urgency.level.toLowerCase()}`}>{analysis.urgency.level}</span></strong></div><div className="urgency-gauge" role="meter" aria-label="Urgency score" aria-valuenow={analysis.urgency.score} aria-valuemin={0} aria-valuemax={1}><span style={{ width: `${analysis.urgency.score * 100}%` }} /></div><div className="urgency-scale"><span>0 · Lower concern</span><span>1 · Higher concern</span></div></div>
      <div className="routing-result"><Building2 size={24} /><div><span>Routed department</span><strong>{complaint.departmentName || 'Awaiting routing review'}</strong><small>{complaint.officerName ? `Assigned to ${complaint.officerName}` : 'Awaiting officer assignment.'}</small></div>{complaint.departmentName && <CheckCircle2 size={20} />}</div>
      {complaint.slaDeadline && <p className="analysis-sla">Target deadline: <strong>{formatDate(complaint.slaDeadline, true)}</strong><span>Based on the configured priority rule; this is not a confirmed completion time.</span></p>}
      <details className="analysis-explanation"><summary>How this result was calculated <ChevronDown size={16} /></summary>{analysis.matchedTerms.length > 0 && <p className="matched-terms">Matched text: {analysis.matchedTerms.map(term => <span key={term}>{term}</span>)}</p>}
        <div className="urgency-factors">{analysis.urgency.factors.map(factor => <div key={factor.name}><div><strong>{factor.name}</strong><p>{factor.reason}</p></div><span>+{factor.contribution.toFixed(2)}</span></div>)}</div>
        <p className="threshold-note">LOW below {analysis.urgency.thresholds.medium.toFixed(2)} · MEDIUM below {analysis.urgency.thresholds.high.toFixed(2)} · HIGH from {analysis.urgency.thresholds.high.toFixed(2)}. The total is capped at 1.</p>
        <ul className="analysis-warnings">{analysis.warnings.map(warning => <li key={warning}><Info size={13} />{warning}</li>)}</ul><p className="analysis-version">Rule version: {analysis.version}. Your original category: {complaint.reportedCategory || 'Not specified'}.</p>
      </details>
    </section>
    {complaint.duplicateGroup && <section className="panel associated-report"><GitMerge size={26} /><div><span className="eyebrow muted">{complaint.parentComplaintId ? 'A SHARED CONCERN' : 'REPORTS ASSOCIATED WITH YOUR ISSUE'}</span><h2>{complaint.parentComplaintId ? `Associated with #${complaint.duplicateGroup.complaintId}` : 'Your report is bringing related concerns together.'}</h2><p>{complaint.duplicateGroup.reportCount} reports from {complaint.duplicateGroup.supportCount} {complaint.duplicateGroup.supportCount === 1 ? 'citizen' : 'citizens'} · {statusLabel(complaint.duplicateGroup.status)}</p><small>Original reports and uploads are public; internal case records stay separate. Association does not close or resolve an issue.</small></div></section>}
    {canAssociate && <section className="panel similar-panel"><div className="panel-heading"><div><span className="eyebrow muted">ONE ISSUE. A SHARED CONCERN.</span><h2>Nearby similar reports</h2></div><CopyCheck size={21} /></div>
      {loading ? <p className="similar-message" role="status"><Loader2 className="spin" size={16} />Checking saved matches…</p> : loadError ? <p className="similar-message">Similar reports could not be checked. Your report is saved.</p> : reports.length ? <><p className="similar-intro">This issue may already have been reported. Review the match and choose whether to associate your report.</p><div className="similar-cards">{reports.map(report => <article className="similar-card" key={report.id}><div className="similar-card-heading"><span className="complaint-reference">#{report.complaintId}</span><span className="category-chip">{report.category || analysis.category}</span></div><h3>{report.category || analysis.category} reported nearby</h3><div className="similar-comparison"><span><Sparkles size={14} />{Math.round(report.similarity * 100)}% text similarity</span><span><MapPin size={14} />{Math.round(report.distanceMeters)} m away</span></div><p><Users size={14} />{report.reportCount} {report.reportCount === 1 ? 'report' : 'reports'} · {statusLabel(report.status)}</p><div className="similar-actions"><button className="btn btn-secondary btn-small" onClick={event => { opener.current = event.currentTarget; setPreview(report); }}>View existing complaint</button><button className="btn btn-primary btn-small" disabled={!!busy} onClick={() => void associate(report)}>{busy === report.id ? <Loader2 className="spin" size={14} /> : <GitMerge size={14} />}Add my report</button></div></article>)}</div><p className="similar-footnote"><ShieldCheck size={14} />Keep the report separate if the match describes a different issue. Association is optional.</p></> : <p className="similar-message"><CheckCircle2 size={18} />No eligible similar reports found within {analysis.duplicateSettings.radiusMeters} m. Your report remains independent.</p>}
      {(loadError || error) && <div className="similar-error" role="alert"><p>{loadError || error}</p><button className="text-link" onClick={() => { setError(''); setRevision(value => value + 1); }}><RefreshCw size={14} />Refresh matches</button></div>}
      <details className="duplicate-method"><summary>About these matches</summary><p>Weighted token similarity with word normalization, using a {Math.round(analysis.duplicateSettings.threshold * 100)}% threshold and {analysis.duplicateSettings.radiusMeters} m radius. Only older, open, independent reports from the last {analysis.duplicateSettings.lookbackDays} days are considered. This is a text-similarity fallback, not SBERT or proof that two reports describe the same incident.</p></details>
    </section>}
    {preview && <div className="related-preview-backdrop" onClick={event => { if (event.target === event.currentTarget) setPreview(null); }}><section ref={dialog} className="panel related-preview" role="dialog" aria-modal="true" aria-label="Existing complaint summary"><button className="icon-btn preview-close" aria-label="Close existing complaint" onClick={() => setPreview(null)}><X size={19} /></button><span className="eyebrow muted">EXISTING COMPLAINT #{preview.complaintId}</span><h2>{preview.category || analysis.category} reported nearby</h2><dl><div><dt>Status</dt><dd>{statusLabel(preview.status)}</dd></div><div><dt>Department</dt><dd>{preview.departmentName || 'Awaiting analysis'}</dd></div><div><dt>Reported</dt><dd>{formatDate(preview.createdAt, true)}</dd></div><div><dt>Related reports</dt><dd>{preview.reportCount} from {preview.supportCount} {preview.supportCount === 1 ? 'citizen' : 'citizens'}</dd></div><div><dt>Similarity / distance</dt><dd>{Math.round(preview.similarity * 100)}% / {Math.round(preview.distanceMeters)} m</dd></div></dl><p><ShieldCheck size={17} />Public reports are available in the community feed. Internal work evidence and review notes remain protected.</p>{preview.canViewFull && <Link className="text-link" to={`/citizen/complaints/${preview.complaintId}`}>Open your original report <ArrowRight size={14} /></Link>}<button className="btn btn-primary" disabled={!!busy} onClick={() => void associate(preview)}><GitMerge size={16} />Add my report</button></section></div>}
  </div>;
}
