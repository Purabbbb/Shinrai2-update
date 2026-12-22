import { ChevronDown, Mail } from 'lucide-react';
import { universityConfig } from '../../universityConfig';
import type { PublicStats } from './LandingHero';

interface LandingFaqProps {
  stats: PublicStats | null;
}

export function LandingFaq({ stats }: LandingFaqProps) {
  const slaText =
    stats?.slaHours && Object.keys(stats.slaHours).length > 0
      ? `Target response deadlines depend on priority: ${Object.entries(stats.slaHours)
          .map(([level, hours]) => `${level} within ${hours} hours`)
          .join(', ')}. If a deadline passes without resolution, the ticket escalates automatically.`
      : 'Response deadlines are set by issue priority, and any ticket that misses its deadline escalates automatically to the next reviewer.';

  const faqs = [
    {
      q: 'Is my report confidential?',
      a: 'Yes. Reports involving safety, ragging, harassment, medical emergencies or personal wellbeing are marked confidential, never appear on the community feed and go straight to authorized welfare or security heads.',
    },
    {
      q: 'How long does resolution take?',
      a: slaText,
    },
    {
      q: 'Can I write my issue in Hinglish or Hindi?',
      a: 'Yes. Both the ticket form and the campus assistant understand English, Hinglish and Hindi.',
    },
    {
      q: 'Who can sign in to the portal?',
      a: `Students, faculty, mentors, campus staff and administrators with an official ${universityConfig.name} account.`,
    },
    {
      q: 'How does Lost & Found keep my contact details private?',
      a: 'When you post a lost or found item, your phone number is never shown publicly. Handovers are coordinated through the campus helpdesk and security desk.',
    },
  ];

  return (
    <section id="faq" className="lp-section" aria-labelledby="lp-faq-heading">
      <div className="lp-container">
        <div className="lp-faq-grid">
          <div className="lp-faq-left">
            <h2 id="lp-faq-heading" className="lp-h2">
              Common <em>questions</em>
            </h2>
            <p className="lp-lead" style={{ marginTop: 14 }}>
              Answers about privacy, deadlines and how campus requests are handled.
            </p>

            <div className="lp-faq-support">
              <div style={{ fontSize: 15, fontWeight: 700, color: '#0F2447' }}>Still need help?</div>
              <p style={{ margin: 0, fontSize: 15, color: '#475569' }}>
                Reach out to the {universityConfig.name} support desk directly.
              </p>
              <a
                href={`mailto:${universityConfig.supportEmail}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 15,
                  fontWeight: 600,
                  color: '#0F2447',
                  textDecoration: 'none',
                  marginTop: 4,
                }}
              >
                <Mail size={16} aria-hidden="true" />
                {universityConfig.supportEmail}
              </a>
            </div>
          </div>

          <div className="lp-faq-right">
            <div className="lp-faq-list">
              {faqs.map((item, idx) => (
                <details key={item.q} className="lp-faq-item" open={idx === 0}>
                  <summary className="lp-faq-summary">
                    <span>{item.q}</span>
                    <ChevronDown size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
                  </summary>
                  <div className="lp-faq-answer">{item.a}</div>
                </details>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
