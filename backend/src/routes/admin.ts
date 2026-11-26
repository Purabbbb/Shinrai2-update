import { Router } from 'express';
import { stat } from 'node:fs/promises';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { Complaint, CATEGORIES, STATUSES } from '../models/complaint.js';
import { Department, SlaRule, User } from '../models/index.js';
import { findVisibleComplaint } from '../services/complaintAccess.js';
import { analyticsOverview } from '../services/analytics.js';
import { pagedComplaints } from '../services/complaintQueries.js';
import { presentComplaints } from '../services/related.js';
import { availableOfficers, checkVersion, commandHash, commitWork, replayCommand } from '../services/work.js';
import { evidencePath } from '../services/evidence.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const adminRouter = Router();
const access = [authenticate, authorize('ADMIN')];
const commandFields = { requestId: z.string().uuid(), expectedVersion: z.number().int().min(0) };
const objectId = z.string().regex(/^[a-f0-9]{24}$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`); return Number.isFinite(+parsed) && parsed.toISOString().startsWith(value);
}, 'Choose a valid date.');
const queueSchema = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), search: z.string().trim().max(100).default(''),
  status: z.enum([...STATUSES, 'OPEN']).optional(), category: z.enum([...CATEGORIES, 'Uncategorized']).optional(), priority: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional(),
  department: z.union([objectId, z.literal('unassigned')]).optional(), from: date.optional(), to: date.optional(),
  sort: z.enum(['newest', 'oldest', 'priority', 'sla']).default('newest'), scope: z.enum(['issues', 'all', 'linked']).default('issues'),
  sla: z.enum(['breached', 'due_soon', 'missing']).optional(), escalated: z.enum(['true', 'false']).optional(),
}).strict().refine(value => !value.from || !value.to || value.from <= value.to, { message: 'The end date must follow the start date.', path: ['to'] });

adminRouter.get('/admin/complaints', ...access, asyncHandler(async (req, res) => {
  const query = queueSchema.parse(req.query); const now = new Date();
  const filter: Record<string, unknown> = query.scope === 'issues' ? { parentComplaintId: null } : query.scope === 'linked' ? { parentComplaintId: { $ne: null } } : {};
  if (query.search) { const literal = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); filter.$or = ['complaintId', 'title', 'location.label'].map(key => ({ [key]: { $regex: literal, $options: 'i' } })); }
  if (query.category) filter.category = query.category === 'Uncategorized' ? null : query.category;
  if (query.escalated) filter.escalation = query.escalated === 'true' ? { $ne: null } : null;
  if (query.from || query.to) filter.createdAt = { ...(query.from ? { $gte: new Date(`${query.from}T00:00:00+05:30`) } : {}),
    ...(query.to ? { $lt: new Date(+new Date(`${query.to}T00:00:00+05:30`) + 86400000) } : {}) };
  const effective: Record<string, unknown> = {};
  if (query.status) effective._status = query.status === 'OPEN' ? { $ne: 'RESOLVED' } : query.status;
  if (query.priority) effective._priority = query.priority;
  if (query.department) effective._department = query.department === 'unassigned' ? null : new mongoose.Types.ObjectId(query.department);
  if (query.sla) {
    // A resolved issue is no longer an open SLA breach, even if it was closed late.
    if (query.status === 'RESOLVED') { res.json({ complaints: [], total: 0, page: query.page, limit: 15, pages: 0 }); return; }
    effective._status = query.status && query.status !== 'OPEN' ? query.status : { $ne: 'RESOLVED' };
    if (query.sla === 'breached') effective._breached = 1;
    else effective._deadline = query.sla === 'missing' ? null : { $gte: now, $lte: new Date(+now + 86400000) };
  }
  const sort: Record<string, 1 | -1> = query.sort === 'priority' ? { _priorityRank: -1, urgencyScore: -1, createdAt: 1, _id: 1 }
    : query.sort === 'sla' ? { _breached: -1, _deadlineSort: 1, _id: 1 } : { createdAt: query.sort === 'oldest' ? 1 : -1, _id: query.sort === 'oldest' ? 1 : -1 };
  res.json(await pagedComplaints(filter, query.page, 15, sort, effective, true));
}));

adminRouter.get('/admin/config', ...access, asyncHandler(async (_req, res) => {
  const [departments, officers, rules] = await Promise.all([Department.find().sort({ name: 1 }), availableOfficers(), SlaRule.find().sort({ hours: 1 })]);
  res.json({ departments, officers, slaRules: rules.map(rule => ({ priority: rule.priority, hours: rule.hours, version: rule.version, updatedAt: rule.updatedAt })) });
}));
adminRouter.get('/analytics/overview', ...access, asyncHandler(async (req, res) => {
  const query = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) }).strict().parse(req.query);
  res.json(await analyticsOverview(query.days));
}));
adminRouter.get('/admin/complaints/:id', ...access, asyncHandler(async (req, res) => {
  const complaint = await findVisibleComplaint(req);
  const root = complaint.parentComplaintId || complaint._id;
  const [citizen, group, groupTotal] = await Promise.all([User.findById(complaint.citizenId).select('name email'),
    Complaint.find({ $or: [{ _id: root }, { parentComplaintId: root }] }).sort({ createdAt: 1 }).limit(25),
    Complaint.countDocuments({ $or: [{ _id: root }, { parentComplaintId: root }] }),
  ]);
  res.json({ complaint: (await presentComplaints([complaint]))[0], citizen: citizen ? { name: citizen.name, email: citizen.email } : null,
    group: (await presentComplaints(group)).map(item => ({ id: item.id, complaintId: item.complaintId, title: item.title, status: item.status, createdAt: item.createdAt })), groupTotal });
}));

adminRouter.post('/complaints/:id/review', ...access, asyncHandler(async (req, res) => {
  const body = z.object({ ...commandFields, decision: z.enum(['VERIFY', 'REJECT']), notes: z.string().trim().min(10).max(2000) }).strict().parse(req.body);
  const complaint = await findVisibleComplaint(req, true); const actor = req.currentUser!;
  const hash = commandHash(actor._id.toString(), { kind: 'REVIEW', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);
  if (complaint.parentComplaintId || complaint.status !== 'VERIFICATION_PENDING' || !complaint.resolution) throw new ApiError(409, 'Only a submitted resolution awaiting verification can be reviewed.');
  if (complaint.resolutionReviews.length >= 20) throw new ApiError(409, 'This prototype issue has reached its review limit.');
  if (body.decision === 'VERIFY') {
    if (!['BEFORE', 'AFTER'].every(stage => complaint.workEvidence.some(item => item.stage === stage))) throw new ApiError(409, 'Before and after evidence are required for verification.');
    for (const file of complaint.workEvidence) {
      const saved = await stat(evidencePath(file.storageKey)).catch(() => null);
      if (!saved?.isFile() || saved.size !== file.size) throw new ApiError(409, 'Submitted evidence is unavailable. Reject the resolution so the officer can correct it.');
    }
  }
  const now = new Date(); const verified = body.decision === 'VERIFY';
  const review = { decision: verified ? 'VERIFIED' : 'REJECTED', notes: body.notes, reviewedAt: now, reviewedBy: actor._id, reviewerName: actor.name,
    submission: { notes: complaint.resolution.notes, submittedAt: complaint.resolution.submittedAt, submittedBy: complaint.resolution.submittedBy }, evidence: complaint.workEvidence.map(item => item.toObject()) };
  const changes = { status: verified ? 'RESOLVED' : 'IN_PROGRESS', resolvedAt: verified ? now : null,
    ...(verified ? { resolutionNotes: complaint.resolution.notes, resolutionMethod: 'VERIFIED', resolvedBy: actor._id, resolvedByName: actor.name } : {}),
    resolutionReviews: [...complaint.resolutionReviews.map(item => item.toObject()), review],
    ...(!verified ? { resolution: null, workEvidence: complaint.workEvidence.filter(item => item.stage === 'BEFORE').map(item => item.toObject()) } : {}) };
  const result = await commitWork(complaint, body, hash, changes, [{ type: verified ? 'RESOLUTION_VERIFIED' : 'RESOLUTION_REJECTED',
    message: `${verified ? 'Resolution verified' : 'Resolution returned for rework'} by ${actor.name}: ${body.notes}`, actorId: actor._id, createdAt: now },
    { type: verified ? 'RESOLVED' : 'REWORK_REQUIRED', message: verified ? 'The verified issue is now closed.' : 'Work has resumed. A new after photo and resolution submission are required.', actorId: actor._id, createdAt: now }]);
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

adminRouter.post('/complaints/:id/admin-update', ...access, asyncHandler(async (req, res) => {
  const body = z.discriminatedUnion('action', [
    z.object({ ...commandFields, action: z.literal('PRIORITY'), priority: z.enum(['HIGH', 'MEDIUM', 'LOW']), reason: z.string().trim().min(10).max(1000) }).strict(),
    z.object({ ...commandFields, action: z.literal('DEPARTMENT'), departmentId: objectId, reason: z.string().trim().min(10).max(1000) }).strict(),
    z.object({ ...commandFields, action: z.literal('ESCALATE'), reason: z.string().trim().min(10).max(1000) }).strict(),
  ]).parse(req.body);
  const complaint = await findVisibleComplaint(req, true); const actor = req.currentUser!;
  const hash = commandHash(actor._id.toString(), { kind: 'ADMIN_UPDATE', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);
  if (complaint.parentComplaintId || complaint.analysisState !== 'COMPLETE' || complaint.status === 'RESOLVED') throw new ApiError(409, 'Update an analyzed, open independent issue.');
  const audit = { reason: body.reason, at: new Date(), by: actor._id, name: actor.name }; let changes: Record<string, unknown>; let message: string;
  if (body.action === 'PRIORITY') {
    const rule = await SlaRule.findOne({ priority: body.priority }); if (!rule) throw new ApiError(409, 'Configure the priority SLA rule first.');
    changes = { urgencyLevel: body.priority, priorityOverride: { ...audit, level: body.priority }, slaDeadline: new Date(+complaint.createdAt + rule.hours * 3600000) };
    message = `Priority changed to ${body.priority}; the SLA is recalculated from the original submission time. ${body.reason}`;
  } else if (body.action === 'DEPARTMENT') {
    if (!['AI_ANALYZED', 'ASSIGNED'].includes(complaint.status)) throw new ApiError(409, 'Department changes are allowed before officer acceptance.');
    const department = await Department.findById(body.departmentId); if (!department) throw new ApiError(400, 'Choose an existing department.');
    if (complaint.departmentId?.equals(department._id)) throw new ApiError(409, 'The complaint is already routed to this department.');
    changes = { departmentId: department._id, departmentName: department.name, departmentOverride: { ...audit, departmentId: department._id },
      officerId: null, officerName: null, assignedAt: null, status: 'AI_ANALYZED' };
    message = `Routed to ${department.name}; any unaccepted officer assignment was cleared. ${body.reason}`;
  } else {
    if (complaint.escalation) throw new ApiError(409, 'This issue is already marked for escalation.');
    changes = { escalation: audit }; message = `Administrator marked this issue for escalation: ${body.reason}`;
  }
  const result = await commitWork(complaint, body, hash, changes, [{ type: body.action === 'ESCALATE' ? 'ESCALATED' : `${body.action}_CHANGED`, message, actorId: actor._id }]);
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

adminRouter.post('/admin/sla-rules', ...access, asyncHandler(async (req, res) => {
  const body = z.object({ priority: z.enum(['HIGH', 'MEDIUM', 'LOW']), hours: z.number().int().min(1).max(720), expectedVersion: z.number().int().min(0) }).strict().parse(req.body);
  const version = body.expectedVersion === 0 ? { $or: [{ version: 0 }, { version: { $exists: false } }] } : { version: body.expectedVersion };
  const rule = await SlaRule.findOneAndUpdate({ priority: body.priority, ...version }, { $set: { hours: body.hours, updatedBy: req.currentUser!._id }, $inc: { version: 1 } }, { new: true });
  if (!rule) {
    const existing = await SlaRule.findOne({ priority: body.priority });
    if (!existing || existing.hours !== body.hours || existing.version !== body.expectedVersion + 1 || !existing.updatedBy?.equals(req.currentUser!._id)) throw new ApiError(409, 'The SLA rule changed. Refresh before saving.');
    res.json({ rule: { priority: existing.priority, hours: existing.hours, version: existing.version } }); return;
  }
  res.json({ rule: { priority: rule.priority, hours: rule.hours, version: rule.version } });
}));
