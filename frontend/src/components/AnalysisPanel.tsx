import { useState } from 'react';
import { Building2, CheckCircle2, ChevronDown, Info, Sparkles } from 'lucide-react';
import { formatDate, type Complaint } from '../types/complaints';

export function AnalysisPanel({ complaint }: { complaint: Complaint; onChange?: (complaint: Complaint) => void }) {
  const analysis = complaint.aiAnalysis;
  const [expanded, setExpanded] = useState(false);

  if (!analysis) return null;

  return (
    <div className="analysis-results">
      <section className="panel analysis-result-panel">
        <div className="panel-heading">
          <div><span className="eyebrow muted">AI SUGGESTION</span><h2>Classification &amp; Urgency</h2></div>
          <span className="analysis-method"><Sparkles size={13} />Campus Text Rules</span>
        </div>
        <div className="analysis-metrics">
          <div>
            <span>Suggested type</span>
            <strong>{analysis.category}</strong>
            <small>{analysis.source === 'text_rules' ? 'Matched from description' : 'Based on selection'}</small>
          </div>
          <div>
            <span>Confidence</span>
            <strong>{Math.round(analysis.confidence * 100)}<i>%</i></strong>
            <small>Rule match score</small>
          </div>
          <div>
            <span>Similar open issues</span>
            <strong>{analysis.similarCount}</strong>
            <small>In same campus block</small>
          </div>
        </div>

        <div className="urgency-result">
          <div>
            <span>Urgency score</span>
            <strong>
              {analysis.urgency.score.toFixed(2)}{' '}
              <span className={`urgency-pill ${analysis.urgency.level.toLowerCase()}`}>{analysis.urgency.level}</span>
            </strong>
          </div>
          <div className="urgency-gauge"><span style={{ width: `${analysis.urgency.score * 100}%` }} /></div>
        </div>

        <div className="routing-result">
          <Building2 size={24} />
          <div>
            <span>Routed department</span>
            <strong>{complaint.departmentName || 'Pending routing'}</strong>
            <small>{complaint.officerName ? `Assigned to ${complaint.officerName}` : 'Department queue'}</small>
          </div>
          {complaint.departmentName && <CheckCircle2 size={20} />}
        </div>

        {complaint.slaDeadline && (
          <p className="analysis-sla">
            Target SLA deadline: <strong>{formatDate(complaint.slaDeadline, true)}</strong>
          </p>
        )}

        <details className="analysis-explanation" open={expanded} onToggle={e => setExpanded((e.target as HTMLDetailsElement).open)}>
          <summary>How this was calculated <ChevronDown size={16} /></summary>
          {analysis.matchedTerms.length > 0 && (
            <p className="matched-terms">Matched keywords: {analysis.matchedTerms.map(term => <span key={term}>{term}</span>)}</p>
          )}
          <div className="urgency-factors">
            {analysis.urgency.factors.map(factor => (
              <div key={factor.name}>
                <div><strong>{factor.name}</strong><p>{factor.reason}</p></div>
                <span>+{factor.contribution.toFixed(2)}</span>
              </div>
            ))}
          </div>
          <ul className="analysis-warnings">{analysis.warnings.map(w => <li key={w}><Info size={13} />{w}</li>)}</ul>
        </details>
      </section>
    </div>
  );
}
