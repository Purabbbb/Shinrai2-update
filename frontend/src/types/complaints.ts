export const STATUSES = [
  'SUBMITTED',
  'PENDING_MENTOR',
  'FORWARDED',
  'ACCEPTED',
  'IN_PROGRESS',
  'SOLVED',
  'CLOSED',
  'RETURNED_TO_REPORTER',
  'REJECTED',
  'NOT_SOLVED',
  'ESCALATED',
  'REOPENED',
] as const;

export type ComplaintStatus = typeof STATUSES[number];
export type Category = string;

export interface IssueTypeField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'file';
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface IssueType {
  _id: string;
  name: string;
  slug: string;
  group: string;
  description?: string;
  defaultDepartmentId: string | { _id: string; name: string; code: string };
  defaultPriority: 'LOW' | 'MEDIUM' | 'HIGH';
  routingMode: 'MENTOR_REVIEW' | 'DIRECT' | 'HEAD_REVIEW';
  facultyRoutingMode: 'DIRECT' | 'HEAD_REVIEW';
  slaHours: number;
  locationRequired: boolean;
  isConfidential: boolean;
  extraFields: IssueTypeField[];
  quickFixChecklist: string[];
}

export interface CampusBlock {
  _id: string;
  name: string;
  code: string;
  floors: string[];
}

export interface ComplaintLocation {
  blockId?: string | null;
  blockName?: string;
  floor?: string;
  roomOrArea?: string;
  landmark?: string;
  label: string;
}

export interface Evidence {
  id: string;
  kind: 'image' | 'video' | 'document';
  originalName: string;
  mimeType: string;
  size: number;
  url: string;
}

export interface WorkEvidence extends Evidence {
  stage: 'BEFORE' | 'AFTER';
  createdAt: string;
}

export interface Analysis {
  category: string;
  confidence: number;
  source: string;
  matchedTerms: string[];
  method: string;
  version: string;
  warnings: string[];
  nearbyCount: number;
  similarCount: number;
  urgency: {
    score: number;
    level: string;
    factors: { name: string; contribution: number; reason: string }[];
    thresholds: { medium: number; high: number };
  };
}

export interface RelatedReport {
  id: string;
  complaintId: string;
  category: string | null;
  status: ComplaintStatus;
  departmentName: string | null;
  urgencyLevel: string | null;
  createdAt: string;
  reportCount: number;
  supportCount: number;
  similarity: number;
  blockName?: string;
  canViewFull: boolean;
}

export interface Complaint {
  studentName?: string | null;
  citizenName?: string | null;
  isDemo: boolean;
  slaBreachedAt: string | null;
  id: string;
  complaintId: string;
  studentId: string;
  reporterRole?: string;
  mentorId?: string | null;
  title: string;
  description: string;
  issueTypeId?: string | null;
  category: string | null;
  reportedCategory: string | null;
  issueGroup?: string | null;
  isConfidential?: boolean;
  extraFields?: Record<string, string>;
  status: ComplaintStatus;
  escalationLevel?: number;
  location: ComplaintLocation;
  media: Evidence[];
  events: { id: string; type: string; message: string; actorRole?: string; createdAt: string }[];
  aiAnalysis: Analysis | null;
  urgencyScore: number | null;
  urgencyLevel: string | null;
  analysisState: 'PENDING' | 'RUNNING' | 'COMPLETE' | 'FAILED';
  analysisStage: string;
  analysisError: string | null;
  analyzedAt: string | null;
  departmentId: string | null;
  departmentName: string | null;
  officerId: string | null;
  slaDeadline: string | null;
  officerName: string | null;
  assignedAt: string | null;
  workVersion: number;
  workEvidence: WorkEvidence[];
  assignedOfficerId: string | null;
  assignment: { officerId: string; officerName: string | null; assignedAt: string | null } | null;
  resolutionNotes: string | null;
  resolutionMethod: string | null;
  resolvedByName: string | null;
  resolution: { notes: string; submittedAt: string } | null;
  reportStatus: ComplaintStatus;
  resolutionReviews: {
    id: string;
    decision: 'VERIFIED' | 'REJECTED';
    notes: string;
    reviewedAt: string;
    reviewerName: string;
    submission: { notes: string; submittedAt: string };
    evidence: WorkEvidence[];
  }[];
  priorityOverride: { reason: string; at: string; name: string; level: string } | null;
  departmentOverride: { reason: string; at: string; name: string; departmentId: string } | null;
  escalation: { reason: string; at: string; name: string } | null;
  suggestAsFaq?: { suggested: boolean; suggestedAt: string | null; publishedArticleId: string | null };
  parentComplaintId: string | null;
  duplicateCount: number;
  duplicateGroup: Omit<RelatedReport, 'similarity' | 'canViewFull'> | null;
  citizenActionRequired: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  closedAt?: string | null;
}

export interface CitizenSummary {
  mentor?: { id: string; name: string; email: string; department?: string } | null;
  stats: { total: number; open: number; resolved: number; pendingActions: number };
  recentComplaints: Complaint[];
}

export interface ComplaintList {
  complaints: Complaint[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export function statusLabel(status: string) {
  return status.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

export function formatDate(value: string, time = false) {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', ...(time ? { timeStyle: 'short' as const } : {}) }).format(new Date(value));
}

export function fileSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
