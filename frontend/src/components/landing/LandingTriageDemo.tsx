import { useEffect, useState } from 'react';
import { PhoneCall } from 'lucide-react';
import type { CrisisHelplines } from '../CrisisBanner';
import { getConfiguredHelplines, matchesEmergencyTerm } from './emergencyKeywords';

interface LandingTriageDemoProps {
  helplines: CrisisHelplines | null;
}

const SAMPLE_CHIPS = [
  'K Block me wifi nahi chal raha',
  'Boys hostel water cooler leaking',
  'ERP portal hall ticket error',
  'Found a student ID card near library',
];

function classifyPreview(input: string): { category: string; urgency: string; team: string } {
  const lower = input.toLowerCase();
  if (/wifi|wi-fi|internet|network|projector|erp|portal|hall ticket|login/.test(lower)) {
    return { category: 'IT & Academic Systems', urgency: 'High', team: 'IT Support & ERP Cell' };
  }
  if (/hostel|mess|water|cooler|power|electricity|room|fan|ac/.test(lower)) {
    return { category: 'Hostel & Facilities', urgency: 'High', team: 'Campus Maintenance & Warden' };
  }
  if (/lost|found|id card|wallet|bag|keys/.test(lower)) {
    return { category: 'Lost & Found', urgency: 'Normal', team: 'Campus Helpdesk & Security' };
  }
  return { category: 'General Campus Support', urgency: 'Normal', team: 'Assigned Mentor & Department' };
}

export function LandingTriageDemo({ helplines }: LandingTriageDemoProps) {
  const [text, setText] = useState(SAMPLE_CHIPS[0]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    const id = window.setTimeout(() => setLoading(false), 160);
    return () => window.clearTimeout(id);
  }, [text]);

  const isEmergency = matchesEmergencyTerm(text);
  const preview = classifyPreview(text);

  const contacts = getConfiguredHelplines(helplines);

  return (
    <section className="lp-section" style={{ paddingTop: 0 }} aria-labelledby="lp-demo-heading">
      <div className="lp-container">
        <div className="lp-demo-card">
          <div className="lp-demo-left">
            <h2 id="lp-demo-heading" className="lp-h2">
              See how issues are <em>routed</em>
            </h2>
            <p className="lp-lead">
              Type a campus issue in English or Hinglish to preview how it gets grouped and sent to the right team.
            </p>

            <div>
              <label htmlFor="lp-demo-input" style={{ display: 'block', fontSize: 14, fontWeight: 600, color: '#0F2447', marginBottom: 8 }}>
                Try an example issue
              </label>
              <textarea
                id="lp-demo-input"
                className="lp-demo-textarea"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Describe an issue in English or Hinglish..."
              />
            </div>

            <div className="lp-demo-chips" aria-label="Sample issues">
              {SAMPLE_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="lp-demo-chip"
                  onClick={() => setText(chip)}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          <div className="lp-demo-right" aria-live="polite">
            {isEmergency ? (
              <div
                className="lp-demo-result"
                style={{ background: '#FDF2F3', borderColor: '#F5C2C7' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#B91C2E' }}>
                  <PhoneCall size={18} aria-hidden="true" />
                  If this is an emergency, call now
                </div>
                <p style={{ margin: 0, fontSize: 15, color: '#0F2447' }}>
                  Urgent safety, medical or wellbeing concerns are handled immediately and kept private.
                </p>
                {contacts.length > 0 ? (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {contacts.map((c) => (
                      <a
                        key={c.label}
                        href={`tel:${c.number.replace(/\s+/g, '')}`}
                        className="lp-demo-row"
                        style={{ textDecoration: 'none' }}
                      >
                        <span>{c.label}</span>
                        <strong>{c.number}</strong>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#0F2447' }}>
                    Contact campus security or the nearest staff member immediately.
                  </p>
                )}
              </div>
            ) : (
              <div className="lp-demo-result">
                <div className="lp-demo-meta">
                  <span style={{ fontWeight: 600, color: '#0F2447' }}>Routing preview</span>
                  <span>Illustrative preview</span>
                </div>
                {loading ? (
                  <div style={{ display: 'grid', gap: 12 }}>
                    <div className="lp-shimmer" />
                    <div className="lp-shimmer" style={{ width: '82%' }} />
                    <div className="lp-shimmer" style={{ width: '68%' }} />
                  </div>
                ) : (
                  <div className="lp-demo-rows">
                    <div className="lp-demo-row">
                      <span>Category</span>
                      <strong>{preview.category}</strong>
                    </div>
                    <div className="lp-demo-row">
                      <span>Priority</span>
                      <strong>{preview.urgency}</strong>
                    </div>
                    <div className="lp-demo-row">
                      <span>Suggested team</span>
                      <strong>{preview.team}</strong>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
