import { useState, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import { CAMPUS_IMAGES } from '../../campusImages';

interface RoleConfig {
  id: string;
  label: string;
  headline: string;
  summary: string;
  points: string[];
  image: (typeof CAMPUS_IMAGES)[keyof typeof CAMPUS_IMAGES];
}

const ROLES: RoleConfig[] = [
  {
    id: 'student',
    label: 'Student',
    headline: 'Report once and watch every step clearly',
    summary: 'Students can log academic, hostel, IT or personal welfare concerns and confirm when they are truly fixed.',
    points: [
      'Helpful articles appear while you type so simple fixes take seconds.',
      'Sensitive reports stay private and never appear on the community feed.',
      'Reopen any resolved ticket if the problem comes back.',
    ],
    image: CAMPUS_IMAGES['tall-report'],
  },
  {
    id: 'faculty',
    label: 'Faculty',
    headline: 'Keep classrooms and labs ready for teaching',
    summary: 'Faculty can flag projector, smart board, lab software or classroom seating issues directly for their block.',
    points: [
      'Route classroom equipment faults straight to AV and IT support.',
      'Track open fixes across lecture halls before the next session.',
      'Share verified solutions in the campus knowledge base.',
    ],
    image: CAMPUS_IMAGES['feature-kb'],
  },
  {
    id: 'mentor',
    label: 'Mentor',
    headline: 'Guide students and keep tickets moving',
    summary: 'Faculty mentors review incoming student tickets, approve routing and step in if an issue stalls.',
    points: [
      'Review student reports in one focused queue.',
      'Approve or clarify details before handing off to departments.',
      'Receive alerts when a ticket approaches its deadline.',
    ],
    image: CAMPUS_IMAGES['feature-sla'],
  },
  {
    id: 'staff',
    label: 'Staff',
    headline: 'Clear queues with block and floor context',
    summary: 'Maintenance, IT, hostel and registrar teams see exact block, floor and landmark details for every job.',
    points: [
      'Update status and attach resolution photos from the field.',
      'Focus on high-priority tickets flagged by campus rules.',
      'Close the loop once the student confirms the fix.',
    ],
    image: CAMPUS_IMAGES['tall-lostfound'],
  },
  {
    id: 'admin',
    label: 'Admin',
    headline: 'Spot recurring campus bottlenecks early',
    summary: 'Administrators oversee response times, escalation queues and block-level issue trends across the university.',
    points: [
      'Monitor overdue items and escalation queues in real time.',
      'Handle confidential safety and welfare cases securely.',
      'Publish campus-wide help guides and track service health.',
    ],
    image: CAMPUS_IMAGES['gallery-admin'],
  },
];

export function LandingRoles() {
  const [activeId, setActiveId] = useState(ROLES[0].id);
  const activeRole = ROLES.find((r) => r.id === activeId) || ROLES[0];

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = ROLES.findIndex((r) => r.id === activeId);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveId(ROLES[(idx + 1) % ROLES.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveId(ROLES[(idx - 1 + ROLES.length) % ROLES.length].id);
    }
  };

  return (
    <section className="lp-section" style={{ paddingTop: 0 }} aria-labelledby="lp-roles-heading">
      <div className="lp-container">
        <div className="lp-section-head">
          <h2 id="lp-roles-heading" className="lp-h2">
            One portal for <em>every</em> role
          </h2>
          <p className="lp-lead">
            Students, faculty, mentors, department staff and administrators each get the tools they need.
          </p>
        </div>

        <div className="lp-tabs-bar" role="tablist" aria-label="University roles" onKeyDown={handleKeyDown}>
          {ROLES.map((role) => (
            <button
              key={role.id}
              id={`lp-tab-${role.id}`}
              type="button"
              role="tab"
              className="lp-tab-btn"
              aria-selected={activeRole.id === role.id}
              aria-controls={`lp-panel-${role.id}`}
              onClick={() => setActiveId(role.id)}
            >
              {role.label}
            </button>
          ))}
        </div>

        <div
          id={`lp-panel-${activeRole.id}`}
          role="tabpanel"
          aria-labelledby={`lp-tab-${activeRole.id}`}
          className="lp-role-panel"
        >
          <div className="lp-role-copy">
            <h3 className="lp-h3" style={{ fontSize: 30, marginBottom: 12 }}>
              {activeRole.headline}
            </h3>
            <p className="lp-lead" style={{ fontSize: 17 }}>
              {activeRole.summary}
            </p>
            <ul className="lp-role-list">
              {activeRole.points.map((point) => (
                <li key={point}>
                  <Check size={18} color="#16794C" style={{ marginTop: 4, flexShrink: 0 }} aria-hidden="true" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lp-role-card">
            <div className="lp-role-visual">
              <img
                src={activeRole.image.src}
                width={activeRole.image.width}
                height={activeRole.image.height}
                alt={activeRole.image.alt}
                loading="lazy"
                decoding="async"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
