import type { CrisisHelplines } from '../CrisisBanner';

const EMERGENCY_REGEX =
  /\b(suicid(e|al)|kill myself|self[- ]?harm|end my life|marna|khudkushi|unconscious|fainted|bleeding|seizure|chest pain|ambulance|fire|short circuit|sparking|ragging|harass|assault|threat|attack|overdose|behoosh|behosh|aag)\b/i;

export function matchesEmergencyTerm(text: string): boolean {
  return EMERGENCY_REGEX.test(text);
}

const HELPLINE_LABELS: { key: keyof CrisisHelplines; label: string }[] = [
  { key: 'campusSecurityPhone', label: 'Campus Security' },
  { key: 'campusMedicalPhone', label: 'Medical Centre' },
  { key: 'counsellingPhone', label: 'Counselling Support' },
  { key: 'nationalEmergencyNumber', label: 'National Emergency' },
  { key: 'mentalHealthHelpline', label: 'Mental Health Helpline' },
];

export function getConfiguredHelplines(
  helplines: CrisisHelplines | null
): { label: string; number: string }[] {
  if (!helplines) return [];
  return HELPLINE_LABELS.map(({ key, label }) => {
    const value = helplines[key]?.trim();
    return value ? { label, number: value } : null;
  }).filter((item): item is { label: string; number: string } => Boolean(item));
}
