export const CATEGORIES = ['Pothole', 'Damaged Road', 'Garbage', 'Water Leakage', 'Broken Streetlight', 'Drainage', 'Traffic Obstruction', 'Accident', 'Other'] as const;
export const STATUSES = ['SUBMITTED', 'AI_ANALYZED', 'ASSIGNED', 'OFFICER_ACCEPTED', 'IN_PROGRESS', 'RESOLUTION_SUBMITTED', 'VERIFICATION_PENDING', 'RESOLVED'] as const;
export type Category = typeof CATEGORIES[number];
export type ComplaintStatus = typeof STATUSES[number];
export interface Coordinates { latitude: number; longitude: number }
export interface ComplaintLocation extends Coordinates { label: string; source: 'GPS' | 'MAP' | 'MANUAL'; accuracyMeters: number | null }
export interface Evidence { id: string; kind: 'image' | 'video'; originalName: string; mimeType: string; size: number; url: string }
export interface WorkEvidence extends Evidence { stage: 'BEFORE' | 'AFTER'; createdAt: string }
export interface Analysis {
  category: Category; confidence: number; source: 'text_rules' | 'citizen_hint' | 'unclassified'; matchedTerms: string[];
  method: string; version: string; warnings: string[]; nearbyCount: number; similarCount: number;
  urgency: { score: number; level: string; factors: { name: string; contribution: number; reason: string }[]; thresholds: { medium: number; high: number } };
  duplicateMethod: string; duplicateSettings: { radiusMeters: number; threshold: number; lookbackDays: number };
}
export interface RelatedReport {
  id: string; complaintId: string; category: Category | null; status: ComplaintStatus; departmentName: string | null;
  urgencyLevel: string | null; createdAt: string; reportCount: number; supportCount: number;
  similarity: number; distanceMeters: number; canViewFull: boolean;
}
export interface Complaint {
  citizenName?: string | null;
  isDemo: boolean; slaBreachedAt: string | null; id: string; complaintId: string; citizenId: string; title: string; description: string;
  category: Category | null; reportedCategory: Category | null; status: ComplaintStatus; location: ComplaintLocation; media: Evidence[];
  events: { id: string; type: string; message: string; createdAt: string }[];
  aiAnalysis: Analysis | null; urgencyScore: number | null; urgencyLevel: string | null;
  analysisState: 'PENDING' | 'RUNNING' | 'COMPLETE' | 'FAILED'; analysisStage: string; analysisError: string | null; analyzedAt: string | null;
  departmentId: string | null; departmentName: string | null; officerId: string | null; slaDeadline: string | null;
  officerName: string | null; assignedAt: string | null; workVersion: number; workEvidence: WorkEvidence[];
  assignedOfficerId: string | null; assignment: { officerId: string; officerName: string | null; assignedAt: string | null } | null;
  resolutionNotes: string | null; resolutionMethod: 'DIRECT_OFFICER' | 'DIRECT_ADMIN' | 'VERIFIED' | null; resolvedByName: string | null;
  resolution: { notes: string; submittedAt: string } | null;
  reportStatus: ComplaintStatus;
  resolutionReviews: { id: string; decision: 'VERIFIED' | 'REJECTED'; notes: string; reviewedAt: string; reviewerName: string; submission: { notes: string; submittedAt: string }; evidence: WorkEvidence[] }[];
  priorityOverride: { reason: string; at: string; name: string; level: string } | null;
  departmentOverride: { reason: string; at: string; name: string; departmentId: string } | null;
  escalation: { reason: string; at: string; name: string } | null;
  parentComplaintId: string | null; duplicateCount: number; duplicateGroup: Omit<RelatedReport, 'similarity' | 'distanceMeters' | 'canViewFull'> | null;
  citizenActionRequired: boolean; createdAt: string; updatedAt: string; resolvedAt: string | null;
}
export interface CitizenSummary {
  stats: { total: number; open: number; resolved: number; pendingActions: number };
  recentComplaints: Complaint[];
}
export interface ComplaintList { complaints: Complaint[]; total: number; page: number; limit: number; pages: number }
export function statusLabel(status: string) { return status.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()); }
export function formatDate(value: string, time = false) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', ...(time ? { timeStyle: 'short' as const } : {}) }).format(new Date(value));
}
export function fileSize(bytes: number) { return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`; }
