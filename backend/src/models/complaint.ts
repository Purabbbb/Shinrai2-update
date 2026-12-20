import mongoose, { Schema } from 'mongoose';
import { noticeSchema } from './notification.js';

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

export type IssueStatus = typeof STATUSES[number];

export const TERMINAL_STATUSES: IssueStatus[] = ['CLOSED', 'REJECTED'];
export const RESOLVED_OR_CLOSED_STATUSES: IssueStatus[] = ['SOLVED', 'CLOSED'];

const mediaSchema = new Schema({
  kind: { type: String, enum: ['image', 'video', 'document'], required: true },
  storageKey: { type: String, required: true },
  originalName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });

const eventSchema = new Schema({
  type: { type: String, required: true },
  message: { type: String, required: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  actorRole: { type: String, default: 'SYSTEM' },
  createdAt: { type: Date, required: true, default: Date.now },
});

const workEvidenceSchema = new Schema({
  stage: { type: String, enum: ['BEFORE', 'AFTER'], required: true },
  kind: { type: String, enum: ['image'], default: 'image', required: true },
  storageKey: { type: String, required: true },
  originalName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now, required: true },
});

const resolutionSchema = new Schema({
  notes: { type: String, default: '', maxlength: 3000 },
  submittedAt: { type: Date, required: true },
  submittedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { _id: false });

const reviewSchema = new Schema({
  decision: { type: String, enum: ['VERIFIED', 'REJECTED'], required: true },
  notes: { type: String, required: true, maxlength: 2000 },
  reviewedAt: { type: Date, required: true },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  reviewerName: { type: String, required: true },
  submission: { type: resolutionSchema, required: true },
  evidence: { type: [workEvidenceSchema], default: [] },
});

const overrideFields = {
  reason: { type: String, required: true },
  at: { type: Date, required: true },
  by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true },
};

const complaintSchema = new Schema({
  complaintId: { type: String, required: true, unique: true },
  studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  reporterRole: { type: String, enum: ['STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'], default: 'STUDENT' },
  mentorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  clientRequestId: { type: String, required: true },
  requestHash: { type: String, required: true, select: false },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },

  // Data-driven Issue Type fields
  issueTypeId: { type: Schema.Types.ObjectId, ref: 'IssueType', default: null },
  category: { type: String, default: null }, // stores issueType.name
  reportedCategory: { type: String, default: null },
  issueGroup: { type: String, default: null },
  isConfidential: { type: Boolean, default: false },
  extraFields: { type: Schema.Types.Mixed, default: {} },

  status: { type: String, enum: STATUSES, required: true, default: 'SUBMITTED' },
  escalationLevel: { type: Number, default: 0, min: 0, max: 2 }, // 0=none, 1=Dept Head, 2=University Admin

  location: {
    blockId: { type: Schema.Types.ObjectId, ref: 'CampusBlock', default: null },
    blockName: { type: String, default: '' },
    floor: { type: String, default: '' },
    roomOrArea: { type: String, default: '' },
    landmark: { type: String, default: '' },
    label: { type: String, default: 'Campus-wide / Online', maxlength: 200 },
  },

  media: { type: [mediaSchema], default: [] },
  events: { type: [eventSchema], default: [] },
  notificationOutbox: { type: [noticeSchema], default: [], select: false },
  slaBreachedAt: { type: Date, default: null },
  slaNotifiedDeadline: { type: Date, default: null },
  demoKey: { type: String, default: undefined },

  aiAnalysis: { type: Schema.Types.Mixed, default: null },
  analysisState: { type: String, enum: ['PENDING', 'RUNNING', 'COMPLETE', 'FAILED'], default: 'PENDING' },
  analysisStage: { type: String, default: 'QUEUED' },
  analysisError: { type: String, default: null },
  analysisAttempts: { type: Number, default: 0 },
  analysisToken: { type: String, select: false, default: null },
  analysisLeaseUntil: { type: Date, default: null },
  analyzedAt: { type: Date, default: null },

  urgencyScore: { type: Number, min: 0, max: 1, default: null },
  urgencyLevel: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', null], default: null },
  departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
  departmentName: { type: String, default: null },
  officerId: { type: Schema.Types.ObjectId, ref: 'Officer', default: null },
  officerName: { type: String, default: null },
  assignedAt: { type: Date, default: null },
  workVersion: { type: Number, default: 0 },
  workEvidence: { type: [workEvidenceSchema], default: [] },
  resolution: { type: resolutionSchema, default: null },
  resolutionReviews: { type: [reviewSchema], default: [] },
  priorityOverride: { type: new Schema({ ...overrideFields, level: { type: String, enum: ['HIGH', 'MEDIUM', 'LOW'], required: true } }, { _id: false }), default: null },
  departmentOverride: { type: new Schema({ ...overrideFields, departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true } }, { _id: false }), default: null },
  escalation: { type: new Schema(overrideFields, { _id: false }), default: null },
  workRequests: { type: [new Schema({ requestId: String, hash: String }, { _id: false })], default: [], select: false },
  parentComplaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', default: null },
  duplicateCount: { type: Number, default: 0 },
  citizenActionRequired: { type: Boolean, default: false },
  slaDeadline: { type: Date, default: null },
  resolvedAt: { type: Date, default: null },
  closedAt: { type: Date, default: null },
  hashtags: { type: [String], default: [] },

  resolutionNotes: { type: String, default: null, maxlength: 3000 },
  resolutionMethod: { type: String, enum: ['DIRECT_OFFICER', 'DIRECT_ADMIN', 'VERIFIED', 'HEAD_RESOLVED', null], default: null },
  resolvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  resolvedByName: { type: String, default: null },

  suggestAsFaq: {
    suggested: { type: Boolean, default: false },
    suggestedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    suggestedAt: { type: Date, default: null },
    publishedArticleId: { type: Schema.Types.ObjectId, ref: 'KnowledgeArticle', default: null },
  },
}, { timestamps: true, collection: 'complaints' });

complaintSchema.index({ studentId: 1, clientRequestId: 1 }, { unique: true });
complaintSchema.index({ studentId: 1, createdAt: -1 });
complaintSchema.index({ mentorId: 1, status: 1, createdAt: -1 });
complaintSchema.index({ status: 1, createdAt: -1 });
complaintSchema.index({ 'location.blockId': 1, status: 1 });
complaintSchema.index({ analysisState: 1, analysisLeaseUntil: 1, createdAt: 1 });
complaintSchema.index({ parentComplaintId: 1, studentId: 1 });
complaintSchema.index({ officerId: 1, status: 1, slaDeadline: 1 });
complaintSchema.index({ parentComplaintId: 1, departmentId: 1, status: 1, createdAt: -1 });
complaintSchema.index({ status: 1, slaDeadline: 1 });
complaintSchema.index({ isConfidential: 1, status: 1 });
complaintSchema.index({ demoKey: 1 }, { unique: true, sparse: true });
complaintSchema.index({ 'notificationOutbox.deliveredAt': 1 });

export const Complaint = mongoose.model('Complaint', complaintSchema);
export const Counter = mongoose.model('Counter', new Schema({
  _id: { type: String, required: true },
  value: { type: Number, required: true },
}, { collection: 'counters' }));
export type ComplaintDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof complaintSchema>>;

export function publicComplaint(complaint: ComplaintDocument) {
  const location = complaint.location || { blockId: null, blockName: '', floor: '', roomOrArea: '', landmark: '', label: 'Campus-wide / Online' };
  const workMedia = (media: ComplaintDocument['workEvidence'][number]) => ({
    id: media._id.toString(),
    stage: media.stage,
    kind: media.kind,
    originalName: media.originalName,
    mimeType: media.mimeType,
    size: media.size,
    createdAt: media.createdAt,
    url: `/api/complaints/${complaint.complaintId}/media/${media._id.toString()}`,
  });

  return {
    id: complaint._id.toString(),
    complaintId: complaint.complaintId,
    isDemo: !!complaint.demoKey,
    slaBreachedAt: complaint.slaBreachedAt,
    studentId: complaint.studentId.toString(),
    reporterRole: complaint.reporterRole,
    mentorId: complaint.mentorId ? complaint.mentorId.toString() : null,
    title: complaint.title,
    description: complaint.description,
    issueTypeId: complaint.issueTypeId ? complaint.issueTypeId.toString() : null,
    category: complaint.category,
    reportedCategory: complaint.reportedCategory,
    issueGroup: complaint.issueGroup,
    isConfidential: !!complaint.isConfidential,
    extraFields: complaint.extraFields || {},
    status: complaint.status,
    escalationLevel: complaint.escalationLevel || 0,
    location: {
      blockId: location.blockId ? location.blockId.toString() : null,
      blockName: location.blockName || '',
      floor: location.floor || '',
      roomOrArea: location.roomOrArea || '',
      landmark: location.landmark || '',
      label: location.label || 'Campus-wide / Online',
    },
    media: complaint.media.map(media => ({
      id: media._id.toString(),
      kind: media.kind,
      originalName: media.originalName,
      mimeType: media.mimeType,
      size: media.size,
      url: `/api/complaints/${complaint.complaintId}/media/${media._id.toString()}`,
    })),
    events: complaint.events.map(event => ({
      id: event._id.toString(),
      type: event.type,
      message: event.message,
      actorRole: event.actorRole || 'SYSTEM',
      createdAt: event.createdAt,
    })),
    aiAnalysis: complaint.aiAnalysis,
    urgencyScore: complaint.urgencyScore,
    urgencyLevel: complaint.urgencyLevel,
    analysisState: complaint.analysisState,
    analysisStage: complaint.analysisStage,
    analysisError: complaint.analysisError,
    analyzedAt: complaint.analyzedAt,
    departmentId: complaint.departmentId,
    departmentName: complaint.departmentName,
    officerId: complaint.officerId,
    slaDeadline: complaint.slaDeadline,
    assignedOfficerId: complaint.officerId,
    officerName: complaint.officerName,
    assignedAt: complaint.assignedAt,
    workVersion: complaint.workVersion,
    workEvidence: complaint.workEvidence.map(workMedia),
    resolution: complaint.resolution ? { notes: complaint.resolution.notes, submittedAt: complaint.resolution.submittedAt } : null,
    resolutionNotes: complaint.resolutionNotes ?? (['SOLVED', 'CLOSED'].includes(complaint.status) ? complaint.resolution?.notes ?? null : null),
    resolutionMethod: complaint.resolutionMethod ?? null,
    resolvedByName: complaint.resolvedByName,
    resolutionReviews: complaint.resolutionReviews.map(review => ({
      id: review._id.toString(),
      decision: review.decision,
      notes: review.notes,
      reviewedAt: review.reviewedAt,
      reviewerName: review.reviewerName,
      submission: { notes: review.submission.notes, submittedAt: review.submission.submittedAt },
      evidence: review.evidence.map(workMedia),
    })),
    priorityOverride: complaint.priorityOverride ? { level: complaint.priorityOverride.level, reason: complaint.priorityOverride.reason, at: complaint.priorityOverride.at, name: complaint.priorityOverride.name } : null,
    departmentOverride: complaint.departmentOverride ? { reason: complaint.departmentOverride.reason, at: complaint.departmentOverride.at, name: complaint.departmentOverride.name } : null,
    escalation: complaint.escalation ? { reason: complaint.escalation.reason, at: complaint.escalation.at, name: complaint.escalation.name } : null,
    suggestAsFaq: complaint.suggestAsFaq ? {
      suggested: !!complaint.suggestAsFaq.suggested,
      suggestedAt: complaint.suggestAsFaq.suggestedAt || null,
      publishedArticleId: complaint.suggestAsFaq.publishedArticleId ? complaint.suggestAsFaq.publishedArticleId.toString() : null,
    } : { suggested: false, suggestedAt: null, publishedArticleId: null },
    parentComplaintId: complaint.parentComplaintId,
    citizenActionRequired: complaint.citizenActionRequired,
    createdAt: complaint.createdAt,
    updatedAt: complaint.updatedAt,
    resolvedAt: complaint.resolvedAt,
    closedAt: complaint.closedAt,
  };
}
