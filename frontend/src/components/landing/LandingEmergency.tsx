import { useEffect } from 'react';
import { PhoneCall, ShieldAlert } from 'lucide-react';
import type { CrisisHelplines } from '../CrisisBanner';
import { getConfiguredHelplines } from './emergencyKeywords';

interface LandingEmergencyProps {
  helplines: CrisisHelplines | null;
}

export function LandingEmergency({ helplines }: LandingEmergencyProps) {
  const contacts = getConfiguredHelplines(helplines);

  useEffect(() => {
    if (import.meta.env.DEV && helplines && contacts.length === 0) {
      console.warn('[LandingEmergency] No campus emergency phone numbers are configured in branding config.');
    }
  }, [helplines, contacts.length]);

  return (
    <section className="lp-navy-band" aria-labelledby="lp-emergency-heading">
      <div className="lp-container">
        <div className="lp-emergency-grid">
          <div className="lp-emergency-copy" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#FDE68A', fontWeight: 600, fontSize: 15 }}>
              <ShieldAlert size={18} aria-hidden="true" />
              Safety and urgent support
            </div>
            <h2 id="lp-emergency-heading" className="lp-h2 lp-h2-white">
              If this is an emergency, <em>call now</em>
            </h2>
            <p className="lp-how-sub">
              For medical emergencies, fire, electrical hazards, ragging or personal safety concerns, reach out directly instead of waiting in a ticket queue.
            </p>
          </div>

          <div className="lp-emergency-cards">
            {contacts.length > 0 ? (
              <div className="lp-contact-grid">
                {contacts.map((contact) => (
                  <a
                    key={contact.label}
                    href={`tel:${contact.number.replace(/\s+/g, '')}`}
                    className="lp-contact-card"
                  >
                    <span className="lp-contact-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <PhoneCall size={14} aria-hidden="true" />
                      {contact.label}
                    </span>
                    <span className="lp-contact-number">{contact.number}</span>
                  </a>
                ))}
              </div>
            ) : (
              <div
                style={{
                  padding: '24px 28px',
                  borderRadius: 20,
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.18)',
                  color: '#FFFFFF',
                  fontSize: 17,
                  lineHeight: 1.6,
                }}
              >
                Contact campus security or the nearest staff member immediately.
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
