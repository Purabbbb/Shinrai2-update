import { ArrowRight } from 'lucide-react';
import { CAMPUS_IMAGES } from '../../campusImages';
import { useAuth } from '../../hooks/useAuth';

interface LandingBentoProps {
  onNavigate: (to: string) => void;
}

const BLOCK_LETTERS = ['G', 'H', 'I', 'K', 'L', 'M', 'N'];

export function LandingBento({ onNavigate }: LandingBentoProps) {
  const { user } = useAuth();
  const reportRoute = user ? '/student/report' : '/login?next=/student/report';

  const cards = [
    {
      pill: 'Self-service',
      title: 'Knowledge base',
      description: 'Fix common problems yourself, with step-by-step guides.',
      to: '/help',
      image: CAMPUS_IMAGES['feature-kb'],
    },
    {
      pill: 'Accountability',
      title: 'Deadlines and escalation',
      description: 'If a deadline is missed, the issue moves up to the next person automatically.',
      to: reportRoute,
      image: CAMPUS_IMAGES['feature-sla'],
    },
    {
      pill: 'Campus updates',
      title: 'Community feed',
      description: "See what's being fixed around your block. Sensitive reports never appear here.",
      to: '/community',
      image: CAMPUS_IMAGES['feature-community'],
    },
  ];

  return (
    <section className="lp-section" aria-labelledby="lp-daily-heading">
      <div className="lp-container">
        <div className="lp-daily-grid">
          <div className="lp-daily-cards">
            <div className="lp-feature-cards">
              {cards.map((card) => (
                <article
                  key={card.title}
                  className="lp-feature-card"
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                  }}
                >
                  <div className="lp-feature-media">
                    <img
                      src={card.image.src}
                      width={card.image.width}
                      height={card.image.height}
                      alt={card.image.alt}
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="lp-feature-pill">{card.pill}</span>
                  </div>
                  <div className="lp-feature-body">
                    <h3 className="lp-feature-title">{card.title}</h3>
                    <p className="lp-feature-desc">{card.description}</p>
                    <a
                      href={card.to}
                      className="lp-feature-link"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(card.to);
                      }}
                    >
                      Learn more
                      <ArrowRight size={16} aria-hidden="true" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="lp-daily-aside">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h2 id="lp-daily-heading" className="lp-h2">
                Real issues.
                <br />
                Real <em>follow-through.</em>
              </h2>
              <p className="lp-lead">
                Built for daily campus life across classrooms, labs, hostels and student support desks.
              </p>
            </div>

            <div className="lp-gold-card">
              <div className="lp-block-avatars" aria-hidden="true">
                {BLOCK_LETTERS.map((letter) => (
                  <span
                    key={letter}
                    className="lp-block-avatar"
                    style={{ borderColor: '#C9971A' }}
                  >
                    {letter}
                  </span>
                ))}
              </div>
              <h3 className="lp-gold-title">Need help right now?</h3>
              <p className="lp-gold-desc">
                Submit a ticket in under a minute and track every step from your student portal.
              </p>
              <div>
                <button
                  type="button"
                  className="lp-btn lp-btn-navy"
                  onClick={() => onNavigate(reportRoute)}
                >
                  Report an issue
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
