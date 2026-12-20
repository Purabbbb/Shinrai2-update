import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import path from 'node:path';
import express, { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { STATUSES, Complaint, Counter, publicComplaint } from '../models/complaint.js';
import { CampusBlock, IssueType } from '../models/campus.js';
import { Department } from '../models/index.js';
import { universityConfig } from '../universityConfig.js';
import { evidencePath, MAX_IMAGES, removeEvidence, storeEvidence, validateEvidence, type EvidenceInput } from '../services/evidence.js';
import { complaintNotices, notifyCommittedComplaint } from '../services/notifications.js';
import { checkSafety, queueAnalysis } from '../services/intelligence.js';
import { linkReport, presentComplaints, relatedReports } from '../services/related.js';
import { complaintVisibility, findReporterComplaint, findVisibleComplaint as findVisible } from '../services/complaintAccess.js';
import { pagedComplaints } from '../services/complaintQueries.js';
import { checkVersion, commandHash, commitWork, replayCommand } from '../services/work.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

const objectId = z.string().regex(/^[a-f0-9]{24}$/);

const submissionSchema = z.object({
  clientRequestId: z.string().uuid('A valid submission reference is required.'),
  hashtags: z.array(z.string().regex(/^[a-zA-Z0-9_]{1,32}$/)).max(8).optional(),
  title: z.string().trim().min(5, 'Add a title of at least 5 characters.').max(140),
  description: z.string().trim().min(15, 'Describe the issue in at least 15 characters.').max(5000),
  issueTypeId: objectId.optional().nullable(),
  category: z.string().trim().max(100).nullable().optional().default(null),
  extraFields: z.record(z.string(), z.string().max(1000)).optional().default({}),
  location: z.object({
    blockId: objectId.nullable().optional().default(null),
    blockName: z.string().trim().max(80).optional().default(''),
    floor: z.string().trim().max(40).optional().default(''),
    roomOrArea: z.string().trim().max(80).optional().default(''),
    landmark: z.string().trim().max(120).optional().default(''),
    label: z.string().trim().max(200).optional().default(''),
  }).optional().default({ blockId: null, blockName: '', floor: '', roomOrArea: '', landmark: '', label: '' }),
}).strict();

async function parseSubmission(req: Request) {
  if (req.is('application/json')) return { input: submissionSchema.parse(req.body), files: [] as EvidenceInput[] };
  if (!req.is('multipart/form-data') || !Buffer.isBuffer(req.body)) throw new ApiError(415, 'Submit JSON or multipart form data.');
  let form: FormData;
  try {
    form = await new Response(new Uint8Array(req.body), { headers: { 'Content-Type': req.headers['content-type']! } }).formData();
  } catch {
    throw new ApiError(400, 'The uploaded form could not be read. Please try again.');
  }
  const allowed = new Set(['clientRequestId', 'title', 'description', 'issueTypeId', 'category', 'location', 'extraFields', 'hashtags', 'images', 'video']);
  for (const key of form.keys()) if (!allowed.has(key)) throw new ApiError(400, `Unexpected form field: ${key.slice(0, 40)}.`);
  const fields: Record<string, unknown> = {};
  for (const key of ['clientRequestId', 'title', 'description', 'issueTypeId', 'category', 'location', 'extraFields', 'hashtags']) {
    const values = form.getAll(key);
    if (values.length > 1 || values.some(value => typeof value !== 'string')) throw new ApiError(400, `Invalid ${key} field.`);
    if (values[0] !== undefined) fields[key] = values[0];
  }
  if (typeof fields.location === 'string') {
    try { fields.location = JSON.parse(fields.location); } catch { throw new ApiError(400, 'Invalid location data.'); }
  }
  if (typeof fields.extraFields === 'string') {
    try { fields.extraFields = JSON.parse(fields.extraFields); } catch { throw new ApiError(400, 'Invalid extraFields data.'); }
  }
  if (typeof fields.hashtags === 'string') {
    try { fields.hashtags = JSON.parse(fields.hashtags); } catch { throw new ApiError(400, 'Invalid hashtags.'); }
  }
  if (!fields.category) fields.category = null;
  if (!fields.issueTypeId) fields.issueTypeId = null;

  const input = submissionSchema.parse(fields);
  const images = form.getAll('images');
  const videos = form.getAll('video');
  if (images.length > MAX_IMAGES || videos.length > 1) throw new ApiError(400, 'Attach up to 3 images and 1 video per issue.');
  const files: EvidenceInput[] = [];
  for (const [kind, entries] of [['image', images], ['video', videos]] as const) {
    for (const file of entries) {
      if (typeof file === 'string') throw new ApiError(400, 'Evidence must be uploaded as a file.');
      files.push(await validateEvidence(file, kind));
    }
  }
  return { input, files };
}

export const complaintRouter = Router();
complaintRouter.use(authenticate);

const uploadLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many submissions. Please try again later.' },
});

complaintRouter.post('/', authorize('STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'), uploadLimit, express.raw({ type: 'multipart/form-data', limit: '36mb' }), asyncHandler(async (req, res) => {
  const { input, files } = await parseSubmission(req);
  const user = req.currentUser!;
  const studentId = user._id;
  const requestHash = createHash('sha256').update(JSON.stringify({ input, files: files.map(file => ({ name: file.originalName, mime: file.mimeType, hash: file.hash })) })).digest('hex');

  const replay = await Complaint.findOne({ studentId, clientRequestId: input.clientRequestId }).select('+requestHash');
  if (replay) {
    if (replay.requestHash !== requestHash) throw new ApiError(409, 'This submission was already received with different details.');
    res.json({ complaint: publicComplaint(replay), replayed: true });
    return;
  }

  // Resolve IssueType (or fall back to General Query)
  let issueType = input.issueTypeId
    ? await IssueType.findOne({ _id: input.issueTypeId, active: true })
    : input.category
      ? await IssueType.findOne({ name: input.category, active: true })
      : null;
  if (!issueType) {
    issueType = await IssueType.findOne({ slug: 'other-general-query' }) || await IssueType.findOne({ active: true });
  }
  // Deterministic safety/crisis check runs before routing
  const safety = await checkSafety(`${input.title} ${input.description}`);
  if (safety.isEmergency) {
    const emergencyType = await IssueType.findOne({ name: 'Emergency / Crisis' });
    if (emergencyType) issueType = emergencyType;
  }

  let department = issueType ? await Department.findById(issueType.defaultDepartmentId) : null;
  if (safety.isEmergency && !department) {
    department = await Department.findOne({ code: safety.emergencyType === 'SELF_HARM_SUICIDE' ? 'WELFARE' : 'SECURITY' }) || await Department.findOne({ code: 'SECURITY' });
  }

  // Validate required extra fields on IssueType
  if (issueType?.extraFields?.length) {
    for (const field of issueType.extraFields) {
      if (field.required && field.type !== 'file' && !String(input.extraFields?.[field.key] || '').trim()) {
        throw new ApiError(400, `${field.label} is required for ${issueType.name}.`);
      }
    }
  }

  // Resolve campus block location
  let blockName = input.location.blockName || '';
  if (input.location.blockId) {
    const block = await CampusBlock.findById(input.location.blockId);
    if (!block) throw new ApiError(400, 'Selected campus block was not found.');
    blockName = block.name;
  }
  const locationParts = [blockName, input.location.floor, input.location.roomOrArea, input.location.landmark].filter(Boolean);
  const locationLabel = input.location.label || (locationParts.length ? locationParts.join(' · ') : 'Campus-wide / Online');

  // Determine workflow routing:
  // Emergency/Crisis -> skips mentor review and normal SLA queue, immediate escalationLevel=2
  // Students -> PENDING_MENTOR (if issueType.routingMode === 'MENTOR_REVIEW', not confidential, and student has mentorId)
  // Faculty / Mentor / Confidential / Direct -> skips mentor review
  const isEmergency = safety.isEmergency;
  const isStudentMentorFlow = !isEmergency
    && user.role === 'STUDENT'
    && (!issueType || issueType.routingMode === 'MENTOR_REVIEW')
    && !issueType?.isConfidential
    && !!user.mentorId;

  const isHeadReview = isEmergency || (!isStudentMentorFlow && (
    (user.role !== 'STUDENT' && issueType?.facultyRoutingMode === 'HEAD_REVIEW')
    || issueType?.routingMode === 'HEAD_REVIEW'
    || !!issueType?.isConfidential
  ));

  const initialStatus = isEmergency ? 'ESCALATED' : isStudentMentorFlow ? 'PENDING_MENTOR' : isHeadReview ? 'ESCALATED' : 'FORWARDED';
  const escalationLevel = isEmergency ? 2 : isHeadReview ? 1 : 0;

  const media = await storeEvidence(files);
  try {
    const counter = await Counter.findOneAndUpdate({ _id: 'complaints' }, { $inc: { value: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: false });
    const id = new mongoose.Types.ObjectId();
    const reference = `${universityConfig.issuePrefix}-${1000 + counter!.value}`;
    const now = new Date();
    const slaDeadline = isEmergency ? null : issueType ? new Date(now.getTime() + issueType.slaHours * 3600000) : new Date(now.getTime() + 24 * 3600000);

    const events = [
      { type: 'SUBMITTED', message: 'Issue submitted.', actorId: studentId, actorRole: user.role, createdAt: now },
      ...(isEmergency
        ? [{ type: 'ESCALATED', message: `Emergency / Crisis detected (${safety.emergencyType || 'CRITICAL'}). Immediately escalated to designated authority and University Administration.`, actorId: studentId, actorRole: 'SYSTEM', createdAt: now }]
        : isStudentMentorFlow
          ? [{ type: 'PENDING_MENTOR', message: 'Routed to your assigned mentor for review.', actorId: studentId, actorRole: 'SYSTEM', createdAt: now }]
          : isHeadReview
            ? [{ type: 'ESCALATED', message: `Routed directly to ${department?.name || 'Department'} Head for review.`, actorId: studentId, actorRole: 'SYSTEM', createdAt: now }]
            : [{ type: 'FORWARDED', message: `Forwarded directly to ${department?.name || 'Department'}.`, actorId: studentId, actorRole: 'SYSTEM', createdAt: now }]),
    ];

    const resolvedCategory = isEmergency ? 'Emergency / Crisis' : (issueType?.name || input.category || 'Other / General Query');
    const resolvedConfidential = isEmergency || !!issueType?.isConfidential;

    const notificationOutbox = await complaintNotices({
      _id: id,
      complaintId: reference,
      studentId,
      reporterRole: user.role,
      mentorId: isStudentMentorFlow ? user.mentorId : null,
      officerId: null,
      departmentId: department?._id || null,
      departmentName: department?.name || null,
      title: input.title,
      category: resolvedCategory,
      location: { label: locationLabel },
      status: initialStatus,
      isConfidential: resolvedConfidential,
      createdAt: now,
    }, [isEmergency ? 'EMERGENCY_CRISIS' : initialStatus], now);

    const complaint = await Complaint.create({
      _id: id,
      notificationOutbox,
      createdAt: now,
      complaintId: reference,
      studentId,
      reporterRole: user.role,
      mentorId: isStudentMentorFlow ? user.mentorId : null,
      clientRequestId: input.clientRequestId,
      requestHash,
      hashtags: input.hashtags || [],
      title: input.title,
      description: input.description,
      issueTypeId: issueType?._id || null,
      category: resolvedCategory,
      reportedCategory: issueType?.name || input.category || null,
      issueGroup: isEmergency ? 'Safety & Security' : (issueType?.group || 'General'),
      isConfidential: resolvedConfidential,
      extraFields: input.extraFields || {},
      urgencyScore: isEmergency ? 1 : null,
      urgencyLevel: isEmergency ? 'CRITICAL' : (issueType?.defaultPriority || 'MEDIUM'),
      departmentId: department?._id || null,
      departmentName: department?.name || null,
      status: initialStatus,
      escalationLevel,
      slaDeadline,
      location: {
        blockId: input.location.blockId ? new mongoose.Types.ObjectId(input.location.blockId) : null,
        blockName,
        floor: input.location.floor || '',
        roomOrArea: input.location.roomOrArea || '',
        landmark: input.location.landmark || '',
        label: locationLabel,
      },
      media,
      events,
    });

    await notifyCommittedComplaint(complaint._id);
    res.status(201).json({
      complaint: publicComplaint(complaint),
      replayed: false,
      ...(isEmergency ? {
        emergency: {
          isEmergency: true,
          emergencyType: safety.emergencyType,
          severity: 'CRITICAL',
          crisisHelplines: universityConfig.crisisHelplines,
        },
      } : {}),
    });
  } catch (error) {
    await removeEvidence(media);
    if ((error as { code?: number }).code === 11000) {
      const existing = await Complaint.findOne({ studentId, clientRequestId: input.clientRequestId }).select('+requestHash');
      if (existing?.requestHash === requestHash) { res.json({ complaint: publicComplaint(existing), replayed: true }); return; }
      if (existing) throw new ApiError(409, 'An issue already exists for this submission.');
    }
    throw error;
  }
}));

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  status: z.enum(STATUSES).optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
}).strict();

complaintRouter.get('/', authorize('STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'), asyncHandler(async (req, res) => {
  const query = querySchema.parse(req.query);
  const filter: Record<string, unknown> = { ...complaintVisibility(req) };
  if (query.category) filter.category = query.category === 'Uncategorized' ? null : query.category;
  if (query.search) {
    const search = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['complaintId', 'title', 'location.label', 'category'].map(field => ({ [field]: { $regex: search, $options: 'i' } }));
  }
  const order = query.sort === 'oldest' ? 1 : -1;
  res.json(await pagedComplaints(filter, query.page, query.limit, { createdAt: order, _id: order }, query.status ? { _status: query.status } : {}, true));
}));

complaintRouter.get('/:id', authorize('STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'), asyncHandler(async (req, res) => {
  res.json({ complaint: (await presentComplaints([await findVisible(req)]))[0] });
}));

/** Reporter actions: RESUBMIT (when returned), CONFIRM_CLOSE (when SOLVED), REOPEN (when SOLVED/CLOSED -> escalates). */
complaintRouter.post('/:id/reporter-action', authorize('STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'), asyncHandler(async (req, res) => {
  const body = z.object({
    requestId: z.string().uuid(),
    expectedVersion: z.number().int().min(0),
    action: z.enum(['RESUBMIT', 'CONFIRM_CLOSE', 'REOPEN']),
    note: z.string().trim().max(2000).optional(),
  }).strict().parse(req.body);

  const complaint = await findReporterComplaint(req);
  const full = await Complaint.findById(complaint._id).select('+workRequests');
  if (!full) throw new ApiError(404, 'Issue not found.');
  const actor = req.currentUser!;
  if (!full.studentId.equals(actor._id) && actor.role !== 'ADMIN') {
    throw new ApiError(403, 'Only the reporter can perform this action.');
  }
  const hash = commandHash(actor._id.toString(), { kind: 'REPORTER_ACTION', ...body });
  if (replayCommand(full, body, hash)) { res.json({ complaint: (await presentComplaints([full]))[0] }); return; }
  checkVersion(full, body);

  const now = new Date();
  let changes: Record<string, unknown> = {};
  let events: { type: string; message: string; actorId: mongoose.Types.ObjectId; actorRole: string; createdAt: Date }[] = [];

  if (body.action === 'RESUBMIT') {
    if (full.status !== 'RETURNED_TO_REPORTER') throw new ApiError(409, 'Only a returned issue can be resubmitted.');
    if (!body.note || body.note.length < 5) throw new ApiError(400, 'Add details (at least 5 characters) before resubmitting.');
    const nextStatus = full.mentorId && !full.isConfidential ? 'PENDING_MENTOR' : 'FORWARDED';
    changes = {
      status: nextStatus,
      citizenActionRequired: false,
      description: `${full.description}\n\n[Additional details]: ${body.note}`,
    };
    events = [{ type: nextStatus, message: `Reporter provided additional details: ${body.note}`, actorId: actor._id, actorRole: actor.role, createdAt: now }];
  } else if (body.action === 'CONFIRM_CLOSE') {
    if (full.status !== 'SOLVED') throw new ApiError(409, 'Only a solved issue can be confirmed and closed.');
    changes = { status: 'CLOSED', closedAt: now, citizenActionRequired: false };
    events = [{ type: 'CLOSED', message: 'Reporter confirmed the issue is resolved and closed the ticket.', actorId: actor._id, actorRole: actor.role, createdAt: now }];
  } else {
    if (!['SOLVED', 'CLOSED'].includes(full.status)) throw new ApiError(409, 'Only a solved or closed issue can be reopened.');
    if (!body.note || body.note.length < 10) throw new ApiError(400, 'Provide a reason (at least 10 characters) to reopen.');
    const nextLevel = Math.min(2, Math.max(1, (full.escalationLevel || 0) + 1));
    changes = {
      status: 'REOPENED',
      escalationLevel: nextLevel,
      citizenActionRequired: false,
      escalation: { reason: `Reopened by reporter: ${body.note}`, at: now, by: actor._id, name: actor.name },
    };
    events = [{ type: 'REOPENED', message: `Reporter reopened this issue (escalated to Level ${nextLevel}): ${body.note}`, actorId: actor._id, actorRole: actor.role, createdAt: now }];
  }

  const result = await commitWork(full, body, hash, changes, events);
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

const analysisLimit = rateLimit({ windowMs: 60000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { message: 'Too many analysis requests. Please wait a minute.' } });
complaintRouter.post('/:id/analyze', authorize('STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'), analysisLimit, asyncHandler(async (req, res) => {
  const body = z.object({ refresh: z.boolean().optional().default(false) }).strict().parse(req.body || {});
  const complaint = await queueAnalysis(await findReporterComplaint(req), body.refresh);
  res.status(['PENDING', 'RUNNING'].includes(complaint.analysisState) ? 202 : 200).json({ complaint: (await presentComplaints([complaint]))[0] });
}));

complaintRouter.get('/:id/similar', authorize('STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'), asyncHandler(async (req, res) => {
  res.json({ reports: await relatedReports(await findReporterComplaint(req)) });
}));

complaintRouter.post('/:id/upvote', authorize('STUDENT', 'FACULTY'), asyncHandler(async (req, res) => {
  const body = z.object({ parentComplaintId: z.string().regex(/^(?:MRU|SHN)-\d{4,}$/) }).strict().parse(req.body);
  const visible = await findReporterComplaint(req);
  const complaint = await linkReport(visible._id, req.currentUser!._id, body.parentComplaintId);
  res.json({ complaint: (await presentComplaints([complaint]))[0] });
}));

complaintRouter.get('/:id/media/:mediaId', authorize('STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'), asyncHandler(async (req, res, next) => {
  const complaint = await findVisible(req);
  const media = [...complaint.media, ...complaint.workEvidence, ...complaint.resolutionReviews.flatMap(review => [...review.evidence])].find(item => item._id.toString() === req.params.mediaId);
  if (!media) throw new ApiError(404, 'Evidence not found.');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', `inline; filename="evidence.${media.storageKey.split('.').pop()}"`);
  res.sendFile(media.storageKey, { root: path.dirname(evidencePath(media.storageKey)), cacheControl: false, dotfiles: 'deny', headers: { 'Content-Type': media.mimeType, 'X-Content-Type-Options': 'nosniff' } }, error => {
    if (!error) return;
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') next(new ApiError(404, 'The evidence file is unavailable.'));
    else if ((error as { status?: number }).status === 416) next(new ApiError(416, 'The requested evidence range is unavailable.'));
    else next(error);
  });
}));
