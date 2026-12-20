import { AlertTriangle, PhoneCall } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../services/api';

export interface CrisisHelplines {
  campusSecurityPhone: string;
  campusMedicalPhone: string;
  counsellingPhone: string;
  nationalEmergencyNumber: string;
  mentalHealthHelpline: string;
}

interface CrisisBannerProps {
  emergencyType?: string | null;
  helplines?: CrisisHelplines | null;
  compact?: boolean;
  onRaiseTicket?: () => void;
  submittedComplaintPath?: string | null;
}

const LABELS: { key: keyof CrisisHelplines; label: string }[] = [
  { key: 'campusSecurityPhone', label: 'Campus Security (24x7)' },
  { key: 'campusMedicalPhone', label: 'Campus Medical Center' },
  { key: 'counsellingPhone', label: 'Student Counselling Cell' },
  { key: 'nationalEmergencyNumber', label: 'National Emergency' },
  { key: 'mentalHealthHelpline', label: 'Mental Health Helpline' },
];

export function CrisisBanner({
  emergencyType,
  helplines: initialHelplines,
  compact = false,
  onRaiseTicket,
  submittedComplaintPath,
}: CrisisBannerProps) {
  const [helplines, setHelplines] = useState<CrisisHelplines | null>(initialHelplines || null);

  useEffect(() => {
    if (initialHelplines) {
      setHelplines(initialHelplines);
      return;
    }
    let active = true;
    api<{ crisisHelplines?: CrisisHelplines }>('/config/branding')
      .then(data => {
        if (active && data.crisisHelplines) setHelplines(data.crisisHelplines);
      })
      .catch(() => { /* fallback handled below */ });
    return () => { active = false; };
  }, [initialHelplines]);

  const activeNumbers = helplines
    ? LABELS.filter(({ key }) => Boolean(helplines[key]?.trim())).map(({ key, label }) => ({
        label,
        phone: helplines[key].trim(),
      }))
    : [];

  return (
    <section
      className={`mru-crisis-banner ${compact ? 'is-compact' : ''}`}
      role="alert"
      aria-live="assertive"
      aria-label="Emergency and crisis support"
    >
      <div className="mru-crisis-head">
        <span className="mru-crisis-icon" aria-hidden="true">
          <AlertTriangle size={18} />
        </span>
        <div>
          <strong>Immediate Help &amp; Crisis Support</strong>
          {emergencyType && <span className="mru-crisis-type">{emergencyType.replaceAll('_', ' ')}</span>}
        </div>
      </div>

      <p className="mru-crisis-copy">
        If you or someone nearby is in immediate danger, experiencing a medical or fire emergency, or needs urgent emotional support, contact help right now. Support is never conditional on submitting a ticket.
      </p>

      {activeNumbers.length > 0 ? (
        <div className="mru-crisis-links">
          {activeNumbers.map(item => (
            <a
              key={item.label}
              href={`tel:${item.phone.replace(/[^+\d]/g, '')}`}
              className="mru-crisis-call"
            >
              <PhoneCall size={14} />
              <span>
                <strong>{item.label}:</strong> {item.phone}
              </span>
            </a>
          ))}
        </div>
      ) : (
        <p className="mru-crisis-unconfigured">
          Please contact Campus Main Gate Security, the nearest faculty/warden, or local emergency services immediately. (Administrators: configure verified helpline numbers in environment settings.)
        </p>
      )}

      {(onRaiseTicket || submittedComplaintPath) && (
        <div className="mru-crisis-actions">
          {submittedComplaintPath ? (
            <a href={submittedComplaintPath} className="btn btn-secondary btn-small">
              View escalated confidential report
            </a>
          ) : onRaiseTicket ? (
            <button type="button" className="btn btn-secondary btn-small" onClick={onRaiseTicket}>
              Optionally raise a confidential emergency ticket
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
