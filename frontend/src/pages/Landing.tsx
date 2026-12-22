import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CrisisHelplines } from '../components/CrisisBanner';
import { CommandPalette } from '../components/landing/CommandPalette';
import { LandingBento } from '../components/landing/LandingBento';
import { LandingEmergency } from '../components/landing/LandingEmergency';
import { LandingFaq } from '../components/landing/LandingFaq';
import { LandingFooter } from '../components/landing/LandingFooter';
import { LandingGallery } from '../components/landing/LandingGallery';
import { LandingHero, type PublicStats } from '../components/landing/LandingHero';
import { LandingHowItWorks } from '../components/landing/LandingHowItWorks';
import { LandingNavbar } from '../components/landing/LandingNavbar';
import { LandingQuickActions } from '../components/landing/LandingQuickActions';
import { LandingRoles } from '../components/landing/LandingRoles';
import { LandingTriageDemo } from '../components/landing/LandingTriageDemo';
import { api } from '../services/api';
import { universityConfig } from '../universityConfig';
import '../landing.css';

export default function Landing() {
  const navigate = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [helplines, setHelplines] = useState<CrisisHelplines | null>(null);

  const navigateWithTransition = useCallback(
    (to: string) => {
      const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
      if (doc.startViewTransition && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        doc.startViewTransition(() => navigate(to));
      } else {
        navigate(to);
      }
    },
    [navigate]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    let active = true;
    api<PublicStats>('/public/stats')
      .then((data) => {
        if (active) setStats(data);
      })
      .catch(() => {
        /* optional public stats */
      });
    api<{ crisisHelplines?: CrisisHelplines }>('/config/branding')
      .then((data) => {
        if (active && data.crisisHelplines) setHelplines(data.crisisHelplines);
      })
      .catch(() => {
        /* optional helplines */
      });
    return () => {
      active = false;
    };
  }, []);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: universityConfig.name,
    alternateName: universityConfig.shortName,
    description: universityConfig.tagline,
    email: universityConfig.supportEmail,
    url: typeof window !== 'undefined' ? window.location.origin : undefined,
  };

  return (
    <div className="landing">
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      <div className="lp-hero-outer">
        <div className="lp-hero-shell">
          <LandingNavbar onOpenPalette={() => setPaletteOpen(true)} onNavigate={navigateWithTransition} />
          <LandingHero onNavigate={navigateWithTransition} stats={stats} helplines={helplines} />
        </div>
      </div>

      <main id="main-content">
        <LandingQuickActions onNavigate={navigateWithTransition} />
        <LandingHowItWorks />
        <LandingBento onNavigate={navigateWithTransition} />
        <LandingTriageDemo helplines={helplines} />
        <LandingGallery />
        <LandingRoles />
        <LandingEmergency helplines={helplines} />
        <LandingFaq stats={stats} />
      </main>

      <LandingFooter onNavigate={navigateWithTransition} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={navigateWithTransition}
      />
    </div>
  );
}
