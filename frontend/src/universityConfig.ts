export interface UniversityBranding {
  name: string;
  shortName: string;
  tagline: string;
  logoPath: string;
  themePrimaryColor: string;
  themeAccentColor: string;
  allowedEmailDomains: string[];
  supportEmail: string;
}

export const universityConfig: UniversityBranding = {
  // PLACEHOLDER: Confirm exact university name spelling
  name: import.meta.env.VITE_UNIVERSITY_NAME || 'Manavratna University',
  // PLACEHOLDER: Confirm short name
  shortName: import.meta.env.VITE_UNIVERSITY_SHORT_NAME || 'MRU',
  tagline: import.meta.env.VITE_UNIVERSITY_TAGLINE || 'Campus Help, Issue Resolution & Knowledge Portal',
  // PLACEHOLDER: Replace with official logo path
  logoPath: import.meta.env.VITE_UNIVERSITY_LOGO_PATH || '/brand/university-logo.svg',
  // PLACEHOLDER: Confirm brand colors (clean teal default)
  themePrimaryColor: import.meta.env.VITE_THEME_PRIMARY_COLOR || '#0D9488',
  themeAccentColor: import.meta.env.VITE_THEME_ACCENT_COLOR || '#0F766E',
  // PLACEHOLDER: Confirm allowed university email domain(s)
  allowedEmailDomains: (import.meta.env.VITE_ALLOWED_EMAIL_DOMAINS || 'manavratna.edu.in,mru.edu.in')
    .split(',')
    .map((d: string) => d.trim().toLowerCase())
    .filter(Boolean),
  supportEmail: import.meta.env.VITE_SUPPORT_EMAIL || 'helpdesk@manavratna.edu.in',
};
