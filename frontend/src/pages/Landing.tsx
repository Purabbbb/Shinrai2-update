import { ArrowDown, ArrowRight, Camera, Check, ChevronRight, Fingerprint, MapPin, Menu, Network, Radar, ShieldCheck, Sparkles, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../components/ui';
import { BrandFilm } from '../components/BrandFilm';
import { useAuth } from '../hooks/useAuth';
import { rolePath } from '../types';

const features = [
  { icon: Sparkles, title: 'AI-powered governance', body: 'Prototype text analysis, explainable urgency, department routing, and nearby duplicate matching.', phase: 'Available now', accent: 'purple' },
  { icon: Radar, title: 'A city in clear view', body: 'Explore a shared community map and see how issues change across your city.', phase: 'Live map available', accent: 'blue' },
  { icon: ShieldCheck, title: 'Field work you can follow', body: 'Officer assignments, work notes, and before/after evidence are available. Administrators can verify resolutions or return work for correction.', phase: 'Field work available', accent: 'green' },
  { icon: Camera, title: 'A new perspective on safety', body: 'Explore a clearly labeled CCTV video analysis prototype with incidents reviewed by an administrator.', phase: 'Video review available', accent: 'pink' },
];

export default function Landing() {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (window.location.hash === '#brand-film') {
      const frame = requestAnimationFrame(() => document.getElementById('brand-film')?.scrollIntoView({ block: 'start' }));
      return () => cancelAnimationFrame(frame);
    }
  }, []);
  return <div className="landing landing-motion">
    <header className="public-header container"><Brand /><nav className={menuOpen ? 'public-nav open' : 'public-nav'} aria-label="Main navigation">
      <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a><a href="#features" onClick={() => setMenuOpen(false)}>The platform</a><Link to="/community">Community feed</Link>
    </nav><div className="header-actions"><span className="prototype-label">YOUR CITY. YOUR MOVE.</span><Link className="btn btn-secondary btn-small" to={user ? rolePath(user.role) : '/login'}>{user ? 'My workspace' : 'Sign in'}<ArrowRight size={15} /></Link><button className="icon-btn menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation" aria-expanded={menuOpen}>{menuOpen ? <X /> : <Menu />}</button></div></header>
    <main id="main-content">
      <section className="motion-hero container">
        <div className="motion-hero-copy"><div className="eyebrow"><span className="tiny-dot" />A BETTER CITY STARTS WITH US</div>
          <h1>From concern<br />to <span>completion.</span></h1>
        </div>
        <div className="motion-hero-aside"><p>Your voice starts something.<br /> Let's make it count.</p><span>Notice an issue. Connect your community. Follow the change.</span>
          <div className="hero-actions"><Link to="/community/report" className="btn btn-primary">Report an issue <ArrowRight size={17} /></Link><Link to="/community" className="text-link">Explore community <ChevronRight size={17} /></Link></div>
          <div className="hero-note"><Fingerprint size={17} /><span>One city. Many voices. A shared future.</span></div>
        </div>
      </section>
      <section className="motion-feature container" id="brand-film" aria-label="The SHINRAI film">
        <div className="motion-film-heading"><span><span className="motion-live-dot" />THIS IS SHINRAI</span><span>A LITTLE MOMENTUM GOES A LONG WAY. <span className="motion-duration">15 SECONDS</span></span></div>
        <BrandFilm />
        <div className="motion-film-footnote"><span>Small reports. Real change.</span><details><summary>Film description</summary><p>A better city starts with you. A civic report lands on a map, neighbours connect, and an officer steps in. The issue moves from Reported to Assigned to Resolved. SHINRAI: From concern to completion. The illustrated sequence has an original instrumental soundtrack and no dialogue.</p></details></div>
      </section>
      <div className="scope-strip container"><div><span className="phase-badge"><span />Made for your neighbourhood</span><span>Your concerns have a place.</span></div><p>Report an issue, connect nearby concerns, and follow officer progress.</p><Link to="/community">Meet your community <ArrowRight size={16} /></Link></div>
      <section className="workflow-section container" id="how-it-works">
        <div className="section-heading"><div><span className="eyebrow muted">THE BIG PICTURE</span><h2>A clear path to a better city.</h2></div><p>The workflow we’re building,<br />one accountable step at a time.</p></div>
        <div className="workflow-grid">{[
          { number: '01', icon: MapPin, title: 'See it. Report it.', text: 'A photo, a location, and your perspective. Bring a civic concern into focus.' },
          { number: '02', icon: Network, title: 'Reach the right team.', text: 'Analyze, prioritize, and route the issue to the people who can act.' },
          { number: '03', icon: Check, title: 'Make progress visible.', text: 'Follow the work from assignment to a verified, evidence-backed resolution.' },
        ].map(({ number, icon: Icon, title, text }) => <article className="workflow-card" key={number}><div className="workflow-top"><span className="feature-icon"><Icon size={23} /></span><span className="step-number">{number}</span></div><h3>{title}</h3><p>{text}</p></article>)}</div>
      </section>
      <section className="features-section container" id="features"><div className="section-heading"><div><span className="eyebrow muted">DESIGNED FOR THE WHOLE JOURNEY</span><h2>Good governance. Connected.</h2></div><Link to="/roadmap" className="text-link">Explore the roadmap <ArrowRight size={16} /></Link></div>
        <div className="features-grid">{features.map(({ icon: Icon, title, body, phase, accent }) => <article className="feature-card" key={title}><div className={`feature-icon ${accent}`}><Icon size={22} /></div><div><h3>{title}</h3><p>{body}</p><span className="planned-label">{phase}</span></div></article>)}</div>
      </section>
      <section className="community-cta container"><div className="cta-symbol"><Users size={30} /></div><div><span className="eyebrow muted">BUILT ON PARTICIPATION. GROUNDED IN TRUST.</span><h2>Your community. Our shared future.</h2><p>Step into the prototype as a citizen, field officer, or administrator.</p></div><Link to="/login" className="btn btn-primary">Find your workspace <ArrowRight size={17} /></Link></section>
      <div className="container release-note"><ArrowDown size={14} /><p>Every report starts a conversation. Every update makes progress visible. Explore your community and take the first step.</p></div>
    </main><footer className="public-footer container"><Brand /><span>From Concern to Completion</span><span>University capstone · Faridabad / Delhi NCR</span></footer>
  </div>;
}
