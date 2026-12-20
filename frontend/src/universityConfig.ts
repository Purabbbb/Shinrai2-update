export interface UniversityBranding {
  name: string;
  shortName: string;
  tagline: string;
  logoPath: string;
  logoDarkPath: string;
  themePrimaryColor: string;
  themeAccentColor: string;
  allowedEmailDomains: string[];
  supportEmail: string;
}

export const universityConfig: UniversityBranding = {
  name: 'Manav Rachna University',
  shortName: import.meta.env.VITE_UNIVERSITY_SHORT_NAME || 'MRU',
  tagline: import.meta.env.VITE_UNIVERSITY_TAGLINE || 'Campus Help, Issue Resolution & Knowledge Portal',
  logoPath: '/brand/mru-logo-color.webp',
  logoDarkPath: '/brand/mru-logo.png',
  themePrimaryColor: '#0F2447',
  themeAccentColor: '#B91C2E',
  allowedEmailDomains: (import.meta.env.VITE_ALLOWED_EMAIL_DOMAINS || 'manavrachna.edu.in,mru.edu.in')
    .split(',')
    .map((d: string) => d.trim().toLowerCase())
    .filter(Boolean),
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || 'helpdesk@manavrachna.edu.in',
};
