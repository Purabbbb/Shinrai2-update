import { ArrowRight, ClipboardPlus, MessageSquareText, Search } from 'lucide-react';
import { CAMPUS_IMAGES } from '../../campusImages';
import { useAuth } from '../../hooks/useAuth';

interface LandingQuickActionsProps {
  onNavigate: (to: string) => void;
}

const COVERAGE_ITEMS = [
  'G Block',
  'H Block',
  'I & J Blocks',
  'K Block',
  'L Block',
  'M & N Blocks',
  'Central Library',
  'Boys & Girls Hostels',
  'IT Support',
  'Student Welfare',
  'Campus Security',
  'Registrar Office',
];

export function LandingQuickActions({ onNavigate }: LandingQuickActionsProps) {
  const { user } = useAuth();
  const reportRoute = user ? '/student/report' : '/login?next=/student/report';

  const tallCards = [
    {
      title: 'Report an issue',
      description: 'Choose the block, describe the problem, follow every update.',
      to: reportRoute,
      image: CAMPUS_IMAGES['tall-report'],
      Icon: ClipboardPlus,
    },
    {
      title: 'Ask the campus assistant',
      description: 'Ask in English, Hinglish or Hindi and get answers from official campus guides.',
      to: '/chat',
      image: CAMPUS_IMAGES['tall-assistant'],
      Icon: MessageSquareText,
    },
    {
      title: 'Lost & Found',
      description: 'Post what you lost or found. Matches are suggested automatically.',
      to: '/lost-found',
      image: CAMPUS_IMAGES['tall-lostfound'],
      Icon: Search,
    },
  ];

  return (
    <>
      <div className="lp-strip" aria-label="Campus blocks and departments covered">
        <div className="lp-container">
          <div className="lp-strip-inner">
            <span className="lp-strip-label">Across the campus</span>
            <div className="lp-marquee-wrap">
              <div className="lp-marquee-track">
                {[...COVERAGE_ITEMS, ...COVERAGE_ITEMS].map((item, index) => (
                  <span key={`${item}-${index}`} className="lp-marquee-item">
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <section id="services" className="lp-section" aria-labelledby="lp-what-heading">
        <div className="lp-container">
          <div className="lp-what-grid">
            <div className="lp-what-intro">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <h2 id="lp-what-heading" className="lp-h2">
                  Everything you need,
                  <br />
                  <em>in one place</em>
                </h2>
                <p className="lp-lead">
                  Log a campus problem, check official guides or post a lost item without chasing different offices.
                </p>
              </div>
              <div className="lp-what-actions">
                <button type="button" className="lp-btn lp-btn-primary" onClick={() => onNavigate(reportRoute)}>
                  Report an issue
                </button>
                <button type="button" className="lp-btn lp-btn-ghost" onClick={() => onNavigate('/help')}>
                  Help center
                </button>
              </div>
            </div>

            <div className="lp-what-cards">
              <div className="lp-tall-grid">
                {tallCards.map(({ title, description, to, image, Icon }) => (
                  <a
                    key={title}
                    href={to}
                    className="lp-tall-card"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(to);
                    }}
                  >
                    <img
                      src={image.src}
                      width={image.width}
                      height={image.height}
                      alt={image.alt}
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="lp-tall-overlay" aria-hidden="true" />
                    <div className="lp-tall-content">
                      <div className="lp-tall-badge-row">
                        <span className="lp-tall-badge" aria-hidden="true">
                          <Icon size={20} />
                        </span>
                        <span className="lp-tall-arrow" aria-hidden="true">
                          <ArrowRight size={18} />
                        </span>
                      </div>
                      <h3 className="lp-tall-title">{title}</h3>
                      <p className="lp-tall-desc">{description}</p>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
