import { universityConfig } from '../../universityConfig';

interface LandingFooterProps {
  onNavigate: (to: string) => void;
}

export function LandingFooter({ onNavigate }: LandingFooterProps) {
  return (
    <footer className="lp-footer-outer">
      <div className="lp-footer-shell">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img
                  src={universityConfig.logoDarkPath}
                  alt={universityConfig.name}
                  width={40}
                  height={40}
                  style={{ height: 40, width: 'auto' }}
                />
                <div>
                  <div style={{ fontWeight: 700, color: '#FFFFFF', fontSize: 16 }}>
                    {universityConfig.name}
                  </div>
                  <div style={{ fontSize: 14, color: '#CBD5E1' }}>Campus Helpdesk</div>
                </div>
              </div>
              <p style={{ margin: 0, fontSize: 15, color: '#CBD5E1', maxWidth: '34ch', lineHeight: 1.6 }}>
                Official campus issue reporting, knowledge guides and student support for {universityConfig.name}.
              </p>
              <a
                href={`mailto:${universityConfig.supportEmail}`}
                className="lp-footer-link"
                style={{ color: '#FDE68A' }}
              >
                {universityConfig.supportEmail}
              </a>
            </div>

            <div>
              <h3 className="lp-footer-heading">Campus services</h3>
              <ul className="lp-footer-list">
                <li>
                  <a
                    href="/login?next=/student/report"
                    className="lp-footer-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/login?next=/student/report');
                    }}
                  >
                    Report an issue
                  </a>
                </li>
                <li>
                  <a
                    href="/help"
                    className="lp-footer-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/help');
                    }}
                  >
                    Help center
                  </a>
                </li>
                <li>
                  <a
                    href="/lost-found"
                    className="lp-footer-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/lost-found');
                    }}
                  >
                    Lost &amp; Found
                  </a>
                </li>
                <li>
                  <a
                    href="/chat"
                    className="lp-footer-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/chat');
                    }}
                  >
                    Campus assistant
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="lp-footer-heading">Portal access</h3>
              <ul className="lp-footer-list">
                <li>
                  <a
                    href="/login"
                    className="lp-footer-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/login');
                    }}
                  >
                    Student &amp; faculty sign in
                  </a>
                </li>
                <li>
                  <a
                    href="/register"
                    className="lp-footer-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/register');
                    }}
                  >
                    Create campus account
                  </a>
                </li>
                <li>
                  <a
                    href="/admin/login"
                    className="lp-footer-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/admin/login');
                    }}
                  >
                    Staff &amp; admin sign in
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="lp-footer-heading">Explore</h3>
              <ul className="lp-footer-list">
                <li>
                  <a
                    href="/community"
                    className="lp-footer-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/community');
                    }}
                  >
                    Community feed
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="lp-footer-link">
                    How resolution works
                  </a>
                </li>
                <li>
                  <a href="#faq" className="lp-footer-link">
                    Frequently asked questions
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="lp-footer-bottom">
            <span>
              &copy; {new Date().getFullYear()} {universityConfig.name}. All rights reserved.
            </span>
            <span className="lp-shortcut-hint">Press Ctrl+K to search</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
