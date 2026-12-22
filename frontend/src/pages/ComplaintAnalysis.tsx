import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Circle, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { AnalysisPanel } from '../components/AnalysisPanel';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import type { Complaint } from '../types/complaints';

const steps = [['QUEUED', 'Complaint and evidence saved'], ['CLASSIFYING', 'Identifying the issue type'], ['DUPLICATES', 'Comparing nearby reports'], ['URGENCY', 'Estimating urgency'], ['ROUTING', 'Determining the department']] as const;
export default function ComplaintAnalysis() {
  const { user } = useAuth();
  const base = user?.role === 'FACULTY' || user?.role === 'MENTOR' ? '/faculty' : '/student';
  const { id } = useParams(); const [complaint, setComplaint] = useState<Complaint | null>(null); const [error, setError] = useState('');
  const [revision, setRevision] = useState(0); const [waiting, setWaiting] = useState(true);
  useEffect(() => {
    let active = true; let timer: ReturnType<typeof setTimeout>; const started = Date.now();
    setWaiting(true); setError('');
    async function poll() {
      try {
        const result = await api<{ complaint: Complaint }>(`/complaints/${encodeURIComponent(id!)}`);
        if (!active) return;
        setComplaint(result.complaint);
        if (['COMPLETE', 'FAILED'].includes(result.complaint.analysisState)) { setWaiting(false); return; }
        if (Date.now() - started > 120000) { setError('Analysis is taking longer than expected. Your saved complaint is safe; check again shortly.'); setWaiting(false); return; }
        timer = setTimeout(() => void poll(), 800);
      } catch (failure) { if (active) { setError((failure as Error).message); setWaiting(false); } }
    }
    api<{ complaint: Complaint }>(`/complaints/${encodeURIComponent(id!)}/analyze`, { method: 'POST', body: JSON.stringify({ refresh: revision > 0 }) })
      .then(result => { if (active) { setComplaint(result.complaint); void poll(); } }).catch(failure => { if (active) { setError((failure as Error).message); setWaiting(false); } });
    return () => { active = false; clearTimeout(timer); };
  }, [id, revision]);
  const finished = complaint?.analysisState === 'COMPLETE' && !waiting;
  const index = steps.findIndex(([stage]) => stage === complaint?.analysisStage);
  return <>
    <Link to={`${base}/complaints`} className="back-link report-back"><ArrowLeft size={15} />Back to my complaints</Link>
    <div className="page-title"><div><span className="eyebrow muted">FROM A CONCERN TO A CLEAR NEXT STEP</span><h1>{finished ? 'Your analysis is ready.' : 'Understanding your report.'}</h1><p>{complaint ? `Complaint #${complaint.complaintId} is safely stored.` : 'Connecting to your saved complaint…'}</p></div>{finished && <span className="analysis-ready"><CheckCircle2 size={17} />Analysis complete</span>}</div>
    {waiting && <section className="panel analysis-processing" role="status"><span className="processing-orb"><Sparkles size={30} /></span><h2>Analyzing your complaint…</h2><p>Working with your description and nearby reports.</p><ol>{steps.map(([stage, label], stepIndex) => <li key={stage} className={stepIndex < index || stage === 'QUEUED' ? 'done' : stepIndex === index ? 'active' : ''}>{stepIndex < index || stage === 'QUEUED' ? <Check size={18} /> : stepIndex === index ? <Loader2 className="spin" size={18} /> : <Circle size={15} />}<span>{label}</span></li>)}</ol><small>Progress reflects the service’s saved processing stage. Your evidence is not visually analyzed.</small></section>}
    {(error || complaint?.analysisState === 'FAILED') && <section className="panel analysis-failure" role="alert"><h2>Saved successfully. Analysis needs another try.</h2><p>{error || complaint?.analysisError}</p><button className="btn btn-primary" onClick={() => setRevision(value => value + 1)}><RefreshCw size={16} />Retry analysis</button></section>}
    {finished && complaint && <AnalysisPanel complaint={complaint} onChange={setComplaint} />}
    {complaint && <div className="analysis-page-actions"><Link className="btn btn-secondary" to={`${base}/complaints/${complaint.complaintId}`} state={{ submitted: true }}>View saved complaint <ArrowRight size={16} /></Link>{finished && !complaint.parentComplaintId && <button className="text-link" onClick={() => setRevision(value => value + 1)}><RefreshCw size={14} />Refresh analysis</button>}</div>}
  </>;
}
