/**
 * Central University Branding & Domain Configuration.
 * Replace placeholder values or override via environment variables before production launch.
 */
export interface CrisisHelplines {
  campusSecurityPhone: string;
  campusMedicalPhone: string;
  counsellingPhone: string;
  nationalEmergencyNumber: string;
  mentalHealthHelpline: string;
}

export interface UniversityConfig {
  name: string;
  shortName: string;
  tagline: string;
  logoPath: string;
  themePrimaryColor: string;
  themeAccentColor: string;
  allowedEmailDomains: string[];
  demoEmailDomain: string;
  issuePrefix: string;
  supportEmail: string;
  crisisHelplines: CrisisHelplines;
}

function parseDomains(raw: string | undefined, fallback: string[]): string[] {
  const list = (raw || '')
    .split(',')
    .map(item => item.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);
  return list.length > 0 ? [...new Set(list)] : fallback;
}

export const universityConfig: UniversityConfig = {
  name: process.env.UNIVERSITY_NAME || 'Manav Rachna University',
  shortName: process.env.UNIVERSITY_SHORT_NAME || 'MRU',
  tagline: process.env.UNIVERSITY_TAGLINE || 'Campus Help, Issue Resolution & Knowledge Portal',
  logoPath: process.env.UNIVERSITY_LOGO_PATH || '/brand/mru-logo-color.webp',
  themePrimaryColor: process.env.THEME_PRIMARY_COLOR || '#0F2447',
  themeAccentColor: process.env.THEME_ACCENT_COLOR || '#B91C2E',
  allowedEmailDomains: parseDomains(process.env.ALLOWED_EMAIL_DOMAINS, ['manavrachna.edu.in', 'manavrachna.com', 'mru.edu.in']),
  demoEmailDomain: 'manavrachna.demo',
  issuePrefix: process.env.ISSUE_ID_PREFIX || 'MRU',
  supportEmail: process.env.SUPPORT_EMAIL || 'helpdesk@manavrachna.edu.in',
  // Admin must verify and configure real campus/helpline numbers via environment variables.
  crisisHelplines: {
    campusSecurityPhone: (process.env.CAMPUS_SECURITY_PHONE || '').trim(),
    campusMedicalPhone: (process.env.CAMPUS_MEDICAL_PHONE || '').trim(),
    counsellingPhone: (process.env.COUNSELLING_PHONE || '').trim(),
    nationalEmergencyNumber: (process.env.NATIONAL_EMERGENCY_NUMBER || '').trim(),
    mentalHealthHelpline: (process.env.MENTAL_HEALTH_HELPLINE || '').trim(),
  },
};

export function isAllowedUniversityEmail(email: string, allowDemo = false): boolean {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex <= 0) return false;
  const domain = normalized.slice(atIndex + 1);
  if (allowDemo && domain === universityConfig.demoEmailDomain) return true;
  return universityConfig.allowedEmailDomains.includes(domain);
}
