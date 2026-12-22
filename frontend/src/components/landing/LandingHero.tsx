import { useEffect, useState, type FormEvent } from 'react';
import { BedDouble, PhoneCall, Search, Wifi } from 'lucide-react';
import { CAMPUS_IMAGES } from '../../campusImages';
import { useAuth } from '../../hooks/useAuth';
import type { CrisisHelplines } from '../CrisisBanner';
import { getConfiguredHelplines, matchesEmergencyTerm } from './emergencyKeywords';

export interface PublicStats {
  totalIssues?: number;
  resolvedIssues?: number;
  departmentsCount?: number;
  blocksCount?: number;
  publishedArticles?: number;
  slaHours?: Record<string, number>;
}

interface LandingHeroProps {
  onNavigate: (to: string) => void;
  stats: PublicStats | null;
  helplines: CrisisHelplines | null;
}

const BLOCK_LETTERS = ['G', 'H', 'I', 'K', 'L', 'M', 'N'];

const SAMPLE_TICKET_STAGES = [
  { id: 'reported', label: 'Reported', status: 'Logged for K Block 204', dot: '#FDE68A' },
  { id: 'mentor', label: 'Mentor', status: 'Reviewed by faculty mentor', dot: '#93C5FD' },
  { id: 'assigned', label: 'Assigned', status: 'Assigned to AV & IT Team', dot: '#34D399' },
  { id: 'resolved', label: 'Fixed', status: 'Confirmed working by student', dot: '#34D399' },
];

export function LandingHero({ onNavigate, stats, helplines }: LandingHeroProps) {
  const { user } = useAuth();
  const [issueText, setIssueText] = useState('');
  const [emergencyNotice, setEmergencyNotice] = useState(false);
  const [ticketStageIdx, setTicketStageIdx] = useState(2);
  const [ticketPaused, setTicketPaused] = useState(false);

  useEffect(() => {
    if (ticketPaused) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setTicketStageIdx((prev) => (prev + 1) % SAMPLE_TICKET_STAGES.length);
    }, 3400);
    return () => window.clearInterval(timer);
  }, [ticketPaused]);

  const activeStage = SAMPLE_TICKET_STAGES[ticketStageIdx];

  const heroImage = CAMPUS_IMAGES.hero;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = issueText.trim();
    if (trimmed && matchesEmergencyTerm(trimmed)) {
      setEmergencyNotice(true);
      return;
    }
    setEmergencyNotice(false);
    if (trimmed) {
      try {
        sessionStorage.setItem('shinrai_prefill_issue', trimmed);
      } catch {
        // ignore storage errors
      }
    }
    if (user) {
      onNavigate('/student/report');
    } else {
      onNavigate('/login?next=/student/report');
    }
  };

  const configuredContacts = getConfiguredHelplines(helplines);

  const statTiles = [
    typeof stats?.blocksCount === 'number' && stats.blocksCount > 0
      ? { value: String(stats.blocksCount), label: 'Campus blocks and hostels covered', navy: false }
      : null,
    typeof stats?.departmentsCount === 'number' && stats.departmentsCount > 0
      ? { value: String(stats.departmentsCount), label: 'Dedicated university support teams', navy: false }
      : null,
    typeof stats?.publishedArticles === 'number' && stats.publishedArticles > 0
      ? { value: String(stats.publishedArticles), label: 'Step-by-step campus help guides', navy: false }
      : null,
    { value: '3 languages', label: 'English, Hinglish and Hindi support', navy: true },
  ].filter((t): t is { value: string; label: string; navy: boolean } => Boolean(t));

  return (
    <section className="lp-hero-body" aria-labelledby="lp-hero-heading">
      <div className="lp-container">
        <div className="lp-hero-grid">
          <div className="lp-hero-copy">
            <span className="lp-chip">
              <span className="lp-chip-dot" aria-hidden="true" />
              Official campus portal
            </span>

            <h1 id="lp-hero-heading" className="lp-h1">
              Report it once.
              <br />
              See it <em>fixed.</em>
            </h1>

            <p className="lp-hero-sub">
              Report problems with Wi-Fi, hostels, classrooms or anything else on campus, and follow each one until it is fixed.
            </p>

            <form className="lp-hero-form" onSubmit={handleSubmit} aria-label="Quick issue report">
              <label htmlFor="lp-hero-issue-input" style={{ position: 'absolute', left: '-9999px' }}>
                Describe your campus issue
              </label>
              <input
                id="lp-hero-issue-input"
                type="text"
                className="lp-hero-input"
                value={issueText}
                onChange={(e) => {
                  setIssueText(e.target.value);
                  if (emergencyNotice) setEmergencyNotice(false);
                }}
                placeholder="What's the issue? e.g. Wi-Fi not working in K Block"
              />
              <button type="submit" className="lp-btn lp-btn-primary">
                Get help
              </button>
            </form>

            {emergencyNotice && (
              <div
                role="alert"
                style={{
                  width: '100%',
                  maxWidth: 540,
                  padding: '16px 20px',
                  borderRadius: 18,
                  background: '#FDF2F3',
                  border: '1px solid #F5C2C7',
                  color: '#0F2447',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#B91C2E', marginBottom: 6 }}>
                  <PhoneCall size={18} aria-hidden="true" />
                  If this is an emergency, call now
                </div>
                {configuredContacts.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {configuredContacts.map((c) => (
                      <a
                        key={c.label}
                        href={`tel:${c.number.replace(/\s+/g, '')}`}
                        className="lp-btn lp-btn-navy"
                        style={{ minHeight: 40, padding: '8px 14px', fontSize: 14 }}
                      >
                        {c.label}: {c.number}
                      </a>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 14 }}>
                    Contact campus security or the nearest staff member immediately.
                  </p>
                )}
              </div>
            )}

            <div className="lp-block-stack-row">
              <div className="lp-block-avatars" aria-hidden="true">
                {BLOCK_LETTERS.map((letter, idx) => (
                  <span
                    key={letter}
                    className={`lp-block-avatar${idx % 3 === 1 ? ' is-soft' : idx === 6 ? ' is-gold' : ''}`}
                  >
                    {letter}
                  </span>
                ))}
              </div>
              <span className="lp-block-stack-label">Covering every block, hostel and the library</span>
            </div>
          </div>

          <div className="lp-hero-visual">
            <div className="lp-hero-photo-frame">
              <img
                src={heroImage.src}
                width={heroImage.width}
                height={heroImage.height}
                alt={heroImage.alt}
                fetchPriority="high"
                style={{
                  backgroundImage: `url("${heroImage.blurDataUrl}")`,
                  backgroundSize: 'cover',
                }}
              />
            </div>

            <div className="lp-hero-float-layer">
              <a
                href="/student/report"
                className="lp-glass-card"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(user ? '/student/report' : '/login?next=/student/report');
                }}
              >
                <span className="lp-glass-icon" aria-hidden="true">
                  <Wifi size={20} />
                </span>
                <span>
                  <span className="lp-glass-title" style={{ display: 'block' }}>Wi-Fi &amp; IT</span>
                  <span className="lp-glass-sub" style={{ display: 'block' }}>Labs, ERP &amp; network</span>
                </span>
              </a>

              <a
                href="/student/report"
                className="lp-glass-card"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(user ? '/student/report' : '/login?next=/student/report');
                }}
              >
                <span className="lp-glass-icon" aria-hidden="true">
                  <BedDouble size={20} />
                </span>
                <span>
                  <span className="lp-glass-title" style={{ display: 'block' }}>Hostel &amp; Mess</span>
                  <span className="lp-glass-sub" style={{ display: 'block' }}>Rooms, water &amp; power</span>
                </span>
              </a>

              <a
                href="/lost-found"
                className="lp-glass-card"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/lost-found');
                }}
              >
                <span className="lp-glass-icon" aria-hidden="true">
                  <Search size={20} />
                </span>
                <span>
                  <span className="lp-glass-title" style={{ display: 'block' }}>Lost &amp; Found</span>
                  <span className="lp-glass-sub" style={{ display: 'block' }}>ID cards &amp; belongings</span>
                </span>
              </a>

              <div
                className="lp-ticket-glass"
                aria-label="Sample ticket progress"
                onMouseEnter={() => setTicketPaused(true)}
                onMouseLeave={() => setTicketPaused(false)}
              >
                <div className="lp-ticket-top">
                  <span>#MRU-1842</span>
                  <span className="lp-ticket-pill">Illustrative</span>
                </div>
                <div className="lp-ticket-title">Projector flicker in K Block 204</div>
                <div className="lp-ticket-steps" aria-live="polite">
                  <span
                    className="lp-ticket-dot"
                    style={{ background: activeStage.dot }}
                    aria-hidden="true"
                  />
                  <span>{activeStage.status}</span>
                </div>
                <div className="lp-ticket-stages" role="group" aria-label="Preview ticket stages">
                  {SAMPLE_TICKET_STAGES.map((stage, idx) => (
                    <button
                      key={stage.id}
                      type="button"
                      className={`lp-ticket-stage-btn${idx === ticketStageIdx ? ' is-active' : ''}`}
                      onClick={() => {
                        setTicketPaused(true);
                        setTicketStageIdx(idx);
                      }}
                    >
                      {stage.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {statTiles.length > 0 && (
        <div className="lp-hero-stats">
          <div className="lp-container">
            <div className="lp-stat-grid">
              {statTiles.map((tile) => (
                <div key={tile.label} className={`lp-stat-tile${tile.navy ? ' is-navy' : ''}`}>
                  <div className="lp-stat-value">{tile.value}</div>
                  <div className="lp-stat-label">{tile.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
