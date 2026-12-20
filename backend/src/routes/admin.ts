import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { Complaint, STATUSES } from '../models/complaint.js';
import { CampusBlock, IssueType } from '../models/campus.js';
import { Department, SlaRule, User } from '../models/index.js';
import { findVisibleComplaint } from '../services/complaintAccess.js';
import { analyticsOverview } from '../services/analytics.js';
import { getAiFeedbackSummary, getHotspots, recordAiOverride } from '../services/aiFeedback.js';
import { pagedComplaints } from '../services/complaintQueries.js';
import { presentComplaints } from '../services/related.js';
import { availableOfficers, checkVersion, commandHash, commitWork, replayCommand } from '../services/work.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const adminRouter = Router();
const access = [authenticate, authorize('ADMIN')];
const commandFields = { requestId: z.string().uuid(), expectedVersion: z.number().int().min(0) };
const objectId = z.string().regex(/^[a-f0-9]{24}$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+parsed) && parsed.toISOString().startsWith(value);
}, 'Choose a valid date.');

const queueSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  search: z.string().trim().max(100).default(''),
  status: z.enum([...STATUSES, 'OPEN']).optional(),
  category: z.string().trim().max(100).optional(),
  priority: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional(),
  department: z.union([objectId, z.literal('unassigned')]).optional(),
  from: date.optional(),
  to: date.optional(),
  sort: z.enum(['newest', 'oldest', 'priority', 'sla']).default('newest'),
  scope: z.enum(['issues', 'all', 'linked']).default('issues'),
  sla: z.enum(['breached', 'due_soon', 'missing']).optional(),
  escalated: z.enum(['true', 'false']).optional(),
}).strict().refine(value => !value.from || !value.to || value.from <= value.to, { message: 'The end date must follow the start date.', path: ['to'] });

adminRouter.get('/admin/complaints', ...access, asyncHandler(async (req, res) => {
  const query = queueSchema.parse(req.query);
  const now = new Date();
  const filter: Record<string, unknown> = query.scope === 'issues' ? { parentComplaintId: null } : query.scope === 'linked' ? { parentComplaintId: { $ne: null } } : {};
  if (query.search) {
    const literal = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['complaintId', 'title', 'location.label', 'category'].map(key => ({ [key]: { $regex: literal, $options: 'i' } }));
  }
  if (query.category) filter.category = query.category === 'Uncategorized' ? null : query.category;
  if (query.escalated) filter.escalationLevel = query.escalated === 'true' ? { $gt: 0 } : 0;
  if (query.from || query.to) {
    filter.createdAt = {
      ...(query.from ? { $gte: new Date(`${query.from}T00:00:00+05:30`) } : {}),
      ...(query.to ? { $lt: new Date(+new Date(`${query.to}T00:00:00+05:30`) + 86400000) } : {}),
    };
  }
  const effective: Record<string, unknown> = {};
  if (query.status) effective._status = query.status === 'OPEN' ? { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] } : query.status;
  if (query.priority) effective._priority = query.priority;
  if (query.department) effective._department = query.department === 'unassigned' ? null : new mongoose.Types.ObjectId(query.department);
  if (query.sla) {
    if (query.status && ['SOLVED', 'CLOSED', 'REJECTED'].includes(query.status)) {
      res.json({ complaints: [], total: 0, page: query.page, limit: 15, pages: 0 });
      return;
    }
    effective._status = query.status && query.status !== 'OPEN' ? query.status : { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] };
    if (query.sla === 'breached') effective._breached = 1;
    else effective._deadline = query.sla === 'missing' ? null : { $gte: now, $lte: new Date(+now + 86400000) };
  }
  const sort: Record<string, 1 | -1> = query.sort === 'priority'
    ? { _priorityRank: -1, urgencyScore: -1, createdAt: 1, _id: 1 }
    : query.sort === 'sla'
      ? { _breached: -1, _deadlineSort: 1, _id: 1 }
      : { createdAt: query.sort === 'oldest' ? 1 : -1, _id: query.sort === 'oldest' ? 1 : -1 };

  res.json(await pagedComplaints(filter, query.page, 15, sort, effective, true));
}));

adminRouter.get('/admin/complaints/export', ...access, asyncHandler(async (_req, res) => {
  const rows = await Complaint.find({ parentComplaintId: null }).sort({ createdAt: -1 }).limit(1000).lean();
  const header = ['Issue ID', 'Title', 'Type', 'Group', 'Status', 'Priority', 'Department', 'Block', 'Escalation Level', 'Created At', 'Resolved At'].join(',');
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map(r => [
    r.complaintId, r.title, r.category, r.issueGroup, r.status, r.urgencyLevel, r.departmentName, r.location?.blockName, r.escalationLevel || 0,
    r.createdAt?.toISOString(), r.resolvedAt?.toISOString() || '',
  ].map(escape).join(','));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="campus-issues.csv"');
  res.send([header, ...lines].join('\n'));
}));

adminRouter.get('/admin/config', ...access, asyncHandler(async (_req, res) => {
  const [departments, officers, rules, issueTypes, blocks] = await Promise.all([
    Department.find().sort({ name: 1 }),
    availableOfficers(),
    SlaRule.find().sort({ hours: 1 }),
    IssueType.find().sort({ group: 1, name: 1 }),
    CampusBlock.find().sort({ name: 1 }),
  ]);
  res.json({
    departments,
    officers,
    issueTypes,
    blocks,
    slaRules: rules.map(rule => ({ priority: rule.priority, hours: rule.hours, version: rule.version, updatedAt: rule.updatedAt })),
  });
}));

adminRouter.get('/analytics/overview', ...access, asyncHandler(async (req, res) => {
  const query = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) }).strict().parse(req.query);
  res.json(await analyticsOverview(query.days));
}));

adminRouter.get('/admin/ai-feedback', ...access, asyncHandler(async (_req, res) => {
  res.json(await getAiFeedbackSummary());
}));

adminRouter.get('/admin/hotspots', ...access, asyncHandler(async (req, res) => {
  const query = z.object({
    windowDays: z.coerce.number().int().min(1).max(30).default(7),
    baselineDays: z.coerce.number().int().min(7).max(90).default(30),
  }).strict().parse(req.query);
  res.json(await getHotspots(query.windowDays, query.baselineDays));
}));

adminRouter.get('/admin/complaints/:id', ...access, asyncHandler(async (req, res) => {
  const complaint = await findVisibleComplaint(req);
  const root = complaint.parentComplaintId || complaint._id;
  const [reporter, group, groupTotal] = await Promise.all([
    User.findById(complaint.studentId).select('name email role enrollmentNumber'),
    Complaint.find({ $or: [{ _id: root }, { parentComplaintId: root }] }).sort({ createdAt: 1 }).limit(25),
    Complaint.countDocuments({ $or: [{ _id: root }, { parentComplaintId: root }] }),
  ]);
  res.json({
    complaint: (await presentComplaints([complaint]))[0],
    citizen: reporter ? { name: reporter.name, email: reporter.email, role: reporter.role } : null,
    group: (await presentComplaints(group)).map(item => ({ id: item.id, complaintId: item.complaintId, title: item.title, status: item.status, createdAt: item.createdAt })),
    groupTotal,
  });
}));

adminRouter.post('/complaints/:id/admin-update', ...access, asyncHandler(async (req, res) => {
  const body = z.discriminatedUnion('action', [
    z.object({ ...commandFields, action: z.literal('PRIORITY'), priority: z.enum(['HIGH', 'MEDIUM', 'LOW']), reason: z.string().trim().min(5).max(1000) }).strict(),
    z.object({ ...commandFields, action: z.literal('CATEGORY'), category: z.string().trim().min(2).max(100), reason: z.string().trim().min(5).max(1000) }).strict(),
    z.object({ ...commandFields, action: z.literal('DEPARTMENT'), departmentId: objectId, reason: z.string().trim().min(5).max(1000) }).strict(),
    z.object({ ...commandFields, action: z.literal('ESCALATE'), reason: z.string().trim().min(5).max(1000) }).strict(),
  ]).parse(req.body);

  const complaint = await findVisibleComplaint(req, true);
  const actor = req.currentUser!;
  const hash = commandHash(actor._id.toString(), { kind: 'ADMIN_UPDATE', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);

  if (complaint.parentComplaintId || ['CLOSED', 'REJECTED'].includes(complaint.status)) {
    throw new ApiError(409, 'Cannot update a closed or linked issue.');
  }
  const audit = { reason: body.reason, at: new Date(), by: actor._id, name: actor.name };
  let changes: Record<string, unknown>;
  let message: string;

  if (body.action === 'PRIORITY') {
    const rule = await SlaRule.findOne({ priority: body.priority });
    if (!rule) throw new ApiError(409, 'Configure the priority SLA rule first.');
    changes = { urgencyLevel: body.priority, priorityOverride: { ...audit, level: body.priority }, slaDeadline: new Date(+complaint.createdAt + rule.hours * 3600000) };
    message = `Priority changed to ${body.priority}. ${body.reason}`;
  } else if (body.action === 'CATEGORY') {
    changes = { category: body.category };
    message = `Category changed to ${body.category}. ${body.reason}`;
  } else if (body.action === 'DEPARTMENT') {
    const department = await Department.findById(body.departmentId);
    if (!department) throw new ApiError(400, 'Choose an existing department.');
    changes = { departmentId: department._id, departmentName: department.name, departmentOverride: { ...audit, departmentId: department._id }, officerId: null, officerName: null, assignedAt: null, status: 'FORWARDED' };
    message = `Routed to ${department.name}. ${body.reason}`;
  } else {
    changes = { status: 'ESCALATED', escalationLevel: 2, escalation: audit };
    message = `University Admin escalated this issue: ${body.reason}`;
  }

  const result = await commitWork(complaint, body, hash, changes, [{ type: body.action === 'ESCALATE' ? 'ESCALATED' : `${body.action}_CHANGED`, message, actorId: actor._id, actorRole: 'ADMIN' }]);
  if (body.action === 'PRIORITY' || body.action === 'CATEGORY') {
    await recordAiOverride({
      complaint,
      finalCategory: body.action === 'CATEGORY' ? body.category : complaint.category,
      finalPriority: body.action === 'PRIORITY' ? body.priority : complaint.urgencyLevel,
      actorId: actor._id,
      actorRole: 'ADMIN',
    });
  }
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

adminRouter.post('/admin/sla-rules', ...access, asyncHandler(async (req, res) => {
  const body = z.object({ priority: z.enum(['HIGH', 'MEDIUM', 'LOW']), hours: z.number().int().min(1).max(720), expectedVersion: z.number().int().min(0) }).strict().parse(req.body);
  const version = body.expectedVersion === 0 ? { $or: [{ version: 0 }, { version: { $exists: false } }] } : { version: body.expectedVersion };
  const rule = await SlaRule.findOneAndUpdate({ priority: body.priority, ...version }, { $set: { hours: body.hours, updatedBy: req.currentUser!._id }, $inc: { version: 1 } }, { new: true });
  if (!rule) {
    const existing = await SlaRule.findOne({ priority: body.priority });
    if (!existing || existing.hours !== body.hours) throw new ApiError(409, 'The SLA rule changed. Refresh before saving.');
    res.json({ rule: { priority: existing.priority, hours: existing.hours, version: existing.version } });
    return;
  }
  res.json({ rule: { priority: rule.priority, hours: rule.hours, version: rule.version } });
}));

// --- DATA-DRIVEN DEPARTMENTS, ISSUE TYPES & BLOCKS ---
adminRouter.post('/admin/departments', ...access, asyncHandler(async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(80),
    code: z.string().trim().min(2).max(20).toUpperCase(),
    contactEmail: z.string().trim().max(120).optional().default(''),
    officeLocation: z.string().trim().max(120).optional().default(''),
    officeHours: z.string().trim().max(120).optional().default('Mon-Fri 9:00 AM - 5:00 PM'),
  }).strict().parse(req.body);
  const department = await Department.create({ ...body, categories: [] });
  res.status(201).json({ department });
}));

adminRouter.post('/admin/issue-types', ...access, asyncHandler(async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(100),
    group: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).optional().default(''),
    defaultDepartmentId: objectId,
    defaultPriority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
    routingMode: z.enum(['MENTOR_REVIEW', 'DIRECT', 'HEAD_REVIEW']).default('MENTOR_REVIEW'),
    facultyRoutingMode: z.enum(['DIRECT', 'HEAD_REVIEW']).default('DIRECT'),
    slaHours: z.coerce.number().int().min(1).max(720).default(24),
    locationRequired: z.boolean().default(true),
    isConfidential: z.boolean().default(false),
    quickFixChecklist: z.array(z.string().trim().max(240)).optional().default([]),
    extraFields: z.array(z.object({
      key: z.string().trim().min(1).max(40),
      label: z.string().trim().min(1).max(80),
      type: z.enum(['text', 'textarea', 'select', 'file']).default('text'),
      required: z.boolean().default(false),
      placeholder: z.string().optional().default(''),
      options: z.array(z.string()).optional().default([]),
    })).optional().default([]),
  }).strict().parse(req.body);
  const slug = body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const issueType = await IssueType.create({ ...body, slug });
  res.status(201).json({ issueType });
}));

adminRouter.post('/admin/blocks', ...access, asyncHandler(async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(80),
    code: z.string().trim().min(2).max(20).toUpperCase(),
    floors: z.array(z.string().trim().max(40)).optional().default(['Ground Floor', '1st Floor', '2nd Floor']),
  }).strict().parse(req.body);
  const block = await CampusBlock.create(body);
  res.status(201).json({ block });
}));
