import express, { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { Complaint, STATUSES } from '../models/complaint.js';
import { IssueType } from '../models/campus.js';
import { Department, Officer, User } from '../models/index.js';
import { currentOfficer, findVisibleComplaint } from '../services/complaintAccess.js';
import { availableOfficers, checkVersion, commandHash, commitWork, replayCommand } from '../services/work.js';
import { presentComplaints } from '../services/related.js';
import { removeEvidence, storeEvidence, validateEvidence } from '../services/evidence.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
import { pagedComplaints } from '../services/complaintQueries.js';

export const workRouter = Router();
const adminAccess = [authenticate, authorize('ADMIN')];
const staffAccess = [authenticate, authorize('STAFF')];
const mentorAccess = [authenticate, authorize('MENTOR')];
const commandFields = { requestId: z.string().uuid(), expectedVersion: z.number().int().min(0) };
const listFields = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  search: z.string().trim().max(100).default(''),
  priority: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional(),
};

function searchFilter(search: string) {
  if (!search) return {};
  const literal = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { $or: ['complaintId', 'title', 'location.label', 'category'].map(field => ({ [field]: { $regex: literal, $options: 'i' } })) };
}

async function list(filter: Record<string, unknown>, page: number, sort: Record<string, 1 | -1>) {
  return pagedComplaints(filter, page, 12, sort.urgencyScore ? { _priorityRank: -1, ...sort } : sort);
}

// --- MENTOR QUEUE & ACTIONS ---
workRouter.get('/mentor/queue', ...mentorAccess, asyncHandler(async (req, res) => {
  const query = z.object({ ...listFields, view: z.enum(['pending', 'all']).default('pending') }).strict().parse(req.query);
  const filter: Record<string, unknown> = {
    mentorId: req.currentUser!._id,
    isConfidential: { $ne: true },
    ...(query.view === 'pending' ? { status: 'PENDING_MENTOR' } : {}),
    ...(query.priority ? { urgencyLevel: query.priority } : {}),
    ...searchFilter(query.search),
  };
  res.json(await list(filter, query.page, { createdAt: -1, _id: -1 }));
}));

workRouter.post('/mentor/issues/:id/action', ...mentorAccess, asyncHandler(async (req, res) => {
  const body = z.object({
    ...commandFields,
    action: z.enum(['FORWARD', 'RETURN', 'REJECT', 'ESCALATE']),
    note: z.string().trim().max(2000).optional(),
    issueTypeId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
    departmentId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  }).strict().parse(req.body);

  const complaint = await findVisibleComplaint(req, true);
  const actor = req.currentUser!;
  if (!complaint.mentorId?.equals(actor._id)) throw new ApiError(403, 'You are not the assigned mentor for this issue.');

  const hash = commandHash(actor._id.toString(), { kind: 'MENTOR_ACTION', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);

  if (complaint.status !== 'PENDING_MENTOR') throw new ApiError(409, 'Only issues awaiting mentor review can be acted on.');

  const now = new Date();
  let changes: Record<string, unknown> = {};
  let events: { type: string; message: string; actorId: typeof actor._id; actorRole: string; createdAt: Date }[] = [];

  if (body.action === 'FORWARD') {
    let deptId = complaint.departmentId;
    let deptName = complaint.departmentName;
    if (body.issueTypeId) {
      const type = await IssueType.findById(body.issueTypeId);
      if (!type) throw new ApiError(400, 'Selected issue type not found.');
      const dept = await Department.findById(body.departmentId || type.defaultDepartmentId);
      if (!dept) throw new ApiError(400, 'Selected department not found.');
      deptId = dept._id;
      deptName = dept.name;
      changes = { issueTypeId: type._id, category: type.name, issueGroup: type.group };
    } else if (body.departmentId) {
      const dept = await Department.findById(body.departmentId);
      if (!dept) throw new ApiError(400, 'Selected department not found.');
      deptId = dept._id;
      deptName = dept.name;
    }
    changes = {
      ...changes,
      status: 'FORWARDED',
      departmentId: deptId,
      departmentName: deptName,
      ...(body.priority ? { urgencyLevel: body.priority } : {}),
    };
    events = [{ type: 'FORWARDED', message: `Mentor ${actor.name} forwarded this issue to ${deptName || 'the department'}.${body.note ? ` Note: ${body.note}` : ''}`, actorId: actor._id, actorRole: 'MENTOR', createdAt: now }];
  } else if (body.action === 'RETURN') {
    if (!body.note || body.note.length < 5) throw new ApiError(400, 'Explain what additional details the student needs to provide.');
    changes = { status: 'RETURNED_TO_REPORTER', citizenActionRequired: true };
    events = [{ type: 'RETURNED_TO_REPORTER', message: `Mentor ${actor.name} returned this issue for details: ${body.note}`, actorId: actor._id, actorRole: 'MENTOR', createdAt: now }];
  } else if (body.action === 'REJECT') {
    if (!body.note || body.note.length < 5) throw new ApiError(400, 'Provide a reason for rejecting this issue.');
    changes = { status: 'REJECTED', resolvedAt: now, resolutionNotes: body.note, resolvedBy: actor._id, resolvedByName: actor.name };
    events = [{ type: 'REJECTED', message: `Mentor ${actor.name} rejected this issue: ${body.note}`, actorId: actor._id, actorRole: 'MENTOR', createdAt: now }];
  } else {
    if (!body.note || body.note.length < 10) throw new ApiError(400, 'Provide an escalation reason (at least 10 characters).');
    changes = {
      status: 'ESCALATED',
      escalationLevel: 1,
      escalation: { reason: body.note, at: now, by: actor._id, name: actor.name },
    };
    events = [{ type: 'ESCALATED', message: `Mentor ${actor.name} escalated this issue: ${body.note}`, actorId: actor._id, actorRole: 'MENTOR', createdAt: now }];
  }

  const result = await commitWork(complaint, body, hash, changes, events);
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

// --- ADMIN WORKFLOW & ASSIGNMENT ---
workRouter.get('/admin/assignments', ...adminAccess, asyncHandler(async (req, res) => {
  const query = z.object({ ...listFields, view: z.enum(['waiting', 'assigned', 'escalated']).default('waiting') }).strict().parse(req.query);
  const viewFilter = query.view === 'waiting'
    ? { officerId: null, status: 'FORWARDED' }
    : query.view === 'escalated'
      ? { $or: [{ status: { $in: ['ESCALATED', 'NOT_SOLVED', 'REOPENED'] } }, { escalationLevel: { $gt: 0 } }], status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] } }
      : { officerId: { $ne: null }, status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] } };

  const result = await list({
    parentComplaintId: null,
    ...viewFilter,
    ...(query.priority ? { urgencyLevel: query.priority } : {}),
    ...searchFilter(query.search),
  }, query.page, { urgencyScore: -1, slaDeadline: 1, createdAt: 1, _id: 1 });

  res.json({ ...result, officers: await availableOfficers() });
}));

workRouter.get('/admin/workflow', ...adminAccess, asyncHandler(async (req, res) => {
  const query = z.object({ ...listFields, view: z.enum(['unassigned', 'assigned', 'resolved']).default('unassigned') }).strict().parse(req.query);
  const scopes = {
    unassigned: { officerId: null, status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] } },
    assigned: { officerId: { $ne: null }, status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] } },
    resolved: { status: { $in: ['SOLVED', 'CLOSED'] } },
  };
  const [records, unassigned, assigned, resolved, officers] = await Promise.all([
    list({ parentComplaintId: null, ...scopes[query.view], ...searchFilter(query.search), ...(query.priority ? { urgencyLevel: query.priority } : {}) }, query.page, { createdAt: -1, _id: -1 }),
    ...Object.values(scopes).map(scope => Complaint.countDocuments({ parentComplaintId: null, ...scope })),
    availableOfficers(),
  ]);
  res.json({ ...records, counts: { unassigned, assigned, resolved }, officers });
}));

// --- DEPARTMENT STAFF & HEAD QUEUES ---
workRouter.get('/staff/tasks', ...staffAccess, asyncHandler(async (req, res) => {
  const officer = await currentOfficer(req);
  const query = z.object({
    ...listFields,
    status: z.enum(['ACTIVE', 'ESCALATED_DEPT', 'ALL', ...STATUSES]).default('ACTIVE'),
    sort: z.enum(['priority', 'deadline', 'newest']).default('priority'),
  }).strict().parse(req.query);

  // Department Heads see escalated/not_solved/reopened issues across their entire department.
  const baseFilter = query.status === 'ESCALATED_DEPT' && officer.isDepartmentHead
    ? { departmentId: officer.departmentId, status: { $in: ['ESCALATED', 'NOT_SOLVED', 'REOPENED'] } }
    : {
        officerId: officer._id,
        ...(query.status === 'ACTIVE'
          ? { status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED', 'SUBMITTED', 'PENDING_MENTOR', 'RETURNED_TO_REPORTER'] } }
          : query.status === 'ALL'
            ? { status: { $nin: ['SUBMITTED', 'PENDING_MENTOR', 'RETURNED_TO_REPORTER', 'REJECTED'] } }
            : { status: query.status }),
      };

  const result = await list(
    { ...baseFilter, ...(query.priority ? { urgencyLevel: query.priority } : {}), ...searchFilter(query.search) },
    query.page,
    query.sort === 'newest' ? { assignedAt: -1, _id: -1 } : query.sort === 'deadline' ? { slaDeadline: 1, _id: 1 } : { urgencyScore: -1, slaDeadline: 1, _id: 1 },
  );
  res.json({ ...result, isDepartmentHead: !!officer.isDepartmentHead });
}));

workRouter.get('/staff/intake', ...staffAccess, asyncHandler(async (req, res) => {
  const officer = await currentOfficer(req);
  const query = z.object({ page: listFields.page, search: listFields.search, scope: z.enum(['department', 'escalated']).default('department') }).strict().parse(req.query);
  // Staff can NEVER see non-forwarded (PENDING_MENTOR / RETURNED_TO_REPORTER / REJECTED) issues.
  const filter = query.scope === 'escalated' && officer.isDepartmentHead
    ? { departmentId: officer.departmentId, parentComplaintId: null, status: { $in: ['ESCALATED', 'NOT_SOLVED', 'REOPENED'] }, ...searchFilter(query.search) }
    : { departmentId: officer.departmentId, officerId: null, parentComplaintId: null, status: { $in: ['FORWARDED', 'ESCALATED', 'REOPENED'] }, ...searchFilter(query.search) };

  const data = await list(filter, query.page, { urgencyScore: -1, createdAt: -1, _id: -1 });
  res.json({ ...data, isDepartmentHead: !!officer.isDepartmentHead });
}));

workRouter.post('/staff/intake/:id/claim', ...staffAccess, asyncHandler(async (req, res) => {
  const body = z.object(commandFields).strict().parse(req.body);
  const officer = await currentOfficer(req);
  const complaint = await Complaint.findOne({ complaintId: req.params.id }).select('+workRequests');
  if (!complaint) throw new ApiError(404, 'This issue could not be found.');
  const user = await User.findOne({ _id: officer.userId, active: true, role: 'STAFF' });
  if (!user) throw new ApiError(403, 'Your staff account is inactive.');
  if (complaint.parentComplaintId || !['FORWARDED', 'ESCALATED', 'REOPENED'].includes(complaint.status)) {
    throw new ApiError(409, 'Only a forwarded or escalated unassigned issue can be claimed.');
  }
  if (complaint.officerId && !officer.isDepartmentHead) throw new ApiError(409, 'This issue has already been claimed.');
  if (!complaint.departmentId?.equals(officer.departmentId)) throw new ApiError(403, 'This issue belongs to another department.');

  const hash = commandHash(req.currentUser!._id.toString(), { kind: 'CLAIM', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);

  const result = await commitWork(
    complaint,
    body,
    hash,
    { officerId: officer._id, officerName: user.name, assignedAt: new Date(), status: 'ACCEPTED' },
    [{ type: 'ACCEPTED', message: `${user.name} claimed and accepted this issue for ${complaint.departmentName}.`, actorId: req.currentUser!._id, actorRole: 'STAFF' }],
  );
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

workRouter.get('/staff/tasks/:id', ...staffAccess, asyncHandler(async (req, res) => {
  res.json({ complaint: (await presentComplaints([await findVisibleComplaint(req, true)]))[0] });
}));

// Admin or Department Head assigns/reassigns an issue to a staff member in that department
workRouter.post('/complaints/:id/assign', authenticate, authorize('ADMIN', 'STAFF'), asyncHandler(async (req, res) => {
  const body = z.object({ ...commandFields, officerId: z.string().regex(/^[a-f0-9]{24}$/) }).strict().parse(req.body);
  const actor = req.currentUser!;
  if (actor.role === 'STAFF') {
    const head = await currentOfficer(req);
    if (!head.isDepartmentHead) throw new ApiError(403, 'Only Department Heads or Administrators can reassign issues.');
  }
  const complaint = await findVisibleComplaint(req, true);
  const hash = commandHash(actor._id.toString(), { kind: 'ASSIGN', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);

  if (complaint.parentComplaintId || ['PENDING_MENTOR', 'RETURNED_TO_REPORTER', 'REJECTED', 'CLOSED'].includes(complaint.status)) {
    throw new ApiError(409, 'Cannot assign an issue in its current state.');
  }
  const officer = await Officer.findOne({ _id: body.officerId, active: true });
  const user = officer ? await User.findOne({ _id: officer.userId, active: true, role: 'STAFF' }) : null;
  if (!officer || !user) throw new ApiError(400, 'Choose an active department staff member.');
  if (!complaint.departmentId || !complaint.departmentId.equals(officer.departmentId)) {
    throw new ApiError(400, 'Choose staff from the assigned department.');
  }

  const reassigned = !!complaint.officerId;
  const result = await commitWork(
    complaint,
    body,
    hash,
    { officerId: officer._id, officerName: user.name, assignedAt: new Date(), status: 'ACCEPTED' },
    [{ type: reassigned ? 'REASSIGNED' : 'ACCEPTED', message: `${reassigned ? 'Reassigned' : 'Assigned'} to ${user.name} in ${complaint.departmentName}.`, actorId: actor._id, actorRole: actor.role }],
  );
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

// Staff work transitions: ACCEPT, START, NOTE, SOLVED, NOT_SOLVED
workRouter.post('/complaints/:id/work', ...staffAccess, asyncHandler(async (req, res) => {
  const body = z.object({
    ...commandFields,
    action: z.enum(['ACCEPT', 'START', 'NOTE', 'SOLVED', 'NOT_SOLVED']),
    notes: z.string().trim().max(3000).optional(),
    suggestAsFaq: z.boolean().optional().default(false),
  }).strict().parse(req.body);

  const complaint = await findVisibleComplaint(req, true);
  const actor = req.currentUser!;
  const hash = commandHash(actor._id.toString(), { kind: 'WORK', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);

  const now = new Date();
  let changes: Record<string, unknown> = {};
  let events: { type: string; message: string; actorId: typeof actor._id; actorRole: string; createdAt?: Date }[];

  if (body.action === 'ACCEPT') {
    if (!['FORWARDED', 'ESCALATED', 'REOPENED'].includes(complaint.status)) throw new ApiError(409, 'Only a forwarded or escalated issue can be accepted.');
    changes = { status: 'ACCEPTED' };
    events = [{ type: 'ACCEPTED', message: `${actor.name} accepted this issue.`, actorId: actor._id, actorRole: 'STAFF' }];
  } else if (body.action === 'START') {
    if (!['ACCEPTED', 'FORWARDED', 'ESCALATED', 'REOPENED'].includes(complaint.status)) throw new ApiError(409, 'Accept the issue before starting work.');
    changes = { status: 'IN_PROGRESS' };
    events = [{ type: 'IN_PROGRESS', message: `${actor.name} started work on this issue.`, actorId: actor._id, actorRole: 'STAFF' }];
  } else if (body.action === 'NOTE') {
    if (!['ACCEPTED', 'IN_PROGRESS', 'ESCALATED', 'REOPENED'].includes(complaint.status)) throw new ApiError(409, 'Work notes can be added while the issue is active.');
    if (!body.notes || body.notes.length < 5) throw new ApiError(400, 'Write a work note of at least 5 characters.');
    events = [{ type: 'WORK_NOTE', message: body.notes, actorId: actor._id, actorRole: 'STAFF' }];
  } else if (body.action === 'SOLVED') {
    if (!['FORWARDED', 'ACCEPTED', 'IN_PROGRESS', 'ESCALATED', 'REOPENED'].includes(complaint.status)) {
      throw new ApiError(409, 'This issue cannot be marked solved in its current state.');
    }
    if (!body.notes || body.notes.length < 10) throw new ApiError(400, 'Describe the resolution in at least 10 characters.');
    changes = {
      status: 'SOLVED',
      resolvedAt: now,
      resolutionNotes: body.notes,
      resolutionMethod: 'DIRECT_OFFICER',
      resolvedBy: actor._id,
      resolvedByName: actor.name,
      citizenActionRequired: true,
      resolution: { notes: body.notes, submittedAt: now, submittedBy: actor._id },
      ...(body.suggestAsFaq ? { suggestAsFaq: { suggested: true, suggestedBy: actor._id, suggestedAt: now, publishedArticleId: null } } : {}),
    };
    events = [{ type: 'SOLVED', message: `Marked SOLVED by ${actor.name}: ${body.notes}`, actorId: actor._id, actorRole: 'STAFF', createdAt: now }];
  } else {
    // NOT_SOLVED -> auto-escalates to Department Head (Level 1) or Admin (Level 2)
    if (!['ACCEPTED', 'IN_PROGRESS', 'FORWARDED', 'ESCALATED', 'REOPENED'].includes(complaint.status)) {
      throw new ApiError(409, 'This issue cannot be marked not solved in its current state.');
    }
    if (!body.notes || body.notes.length < 10) throw new ApiError(400, 'Provide a reason (at least 10 characters) when marking Not Solved.');
    const nextLevel = Math.min(2, Math.max(1, (complaint.escalationLevel || 0) + 1));
    changes = {
      status: 'ESCALATED',
      escalationLevel: nextLevel,
      escalation: { reason: `Marked Not Solved by ${actor.name}: ${body.notes}`, at: now, by: actor._id, name: actor.name },
    };
    events = [
      { type: 'NOT_SOLVED', message: `Marked NOT SOLVED by ${actor.name}: ${body.notes}`, actorId: actor._id, actorRole: 'STAFF', createdAt: now },
      { type: 'ESCALATED', message: `Automatically escalated to Level ${nextLevel} (${nextLevel === 1 ? 'Department Head' : 'University Admin'}).`, actorId: actor._id, actorRole: 'SYSTEM', createdAt: now },
    ];
  }

  const result = await commitWork(complaint, body, hash, changes, events);
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

workRouter.post('/complaints/:id/work-evidence', ...staffAccess, express.raw({ type: 'multipart/form-data', limit: '6mb' }), asyncHandler(async (req, res) => {
  const complaint = await findVisibleComplaint(req, true);
  if (!req.is('multipart/form-data') || !Buffer.isBuffer(req.body)) throw new ApiError(415, 'Upload the evidence as a multipart form.');
  let form: FormData;
  try { form = await new Response(new Uint8Array(req.body), { headers: { 'Content-Type': req.headers['content-type']! } }).formData(); }
  catch { throw new ApiError(400, 'The evidence form could not be read.'); }
  for (const key of form.keys()) if (!['requestId', 'expectedVersion', 'stage', 'image'].includes(key) || form.getAll(key).length !== 1) throw new ApiError(400, 'Unexpected or repeated evidence field.');
  for (const key of ['requestId', 'expectedVersion', 'stage', 'image']) if (form.getAll(key).length !== 1) throw new ApiError(400, 'Complete all evidence fields.');
  const body = z.object({ requestId: commandFields.requestId, expectedVersion: z.coerce.number().int().min(0), stage: z.enum(['BEFORE', 'AFTER']) }).parse({
    requestId: form.get('requestId'), expectedVersion: form.get('expectedVersion'), stage: form.get('stage') });
  const image = form.get('image');
  if (!image || typeof image === 'string') throw new ApiError(400, 'Attach one image.');
  const input = await validateEvidence(image, 'image');
  const hash = commandHash(req.currentUser!._id.toString(), { kind: 'EVIDENCE', ...body, name: input.originalName, mimeType: input.mimeType, imageHash: input.hash });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);
  if (['PENDING_MENTOR', 'RETURNED_TO_REPORTER', 'REJECTED', 'CLOSED'].includes(complaint.status)) {
    throw new ApiError(409, 'Evidence cannot be uploaded in this issue state.');
  }
  const stored = await storeEvidence([input]);
  let committed = false;
  try {
    const previous = complaint.workEvidence.filter(item => item.stage === body.stage);
    const workEvidence = [
      ...complaint.workEvidence.filter(item => item.stage !== body.stage).map(item => item.toObject()),
      { ...stored[0]!, stage: body.stage, uploadedBy: req.currentUser!._id, createdAt: new Date() },
    ];
    const result = await commitWork(
      complaint,
      body,
      hash,
      { workEvidence },
      [{ type: `${body.stage}_EVIDENCE_UPLOADED`, message: `${body.stage === 'BEFORE' ? 'Before' : 'After'} photo ${previous.length ? 'replaced' : 'uploaded'} by ${req.currentUser!.name}.`, actorId: req.currentUser!._id, actorRole: 'STAFF' }],
    );
    committed = result.applied;
    if (committed) await removeEvidence(previous);
    else await removeEvidence(stored);
    res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
  } catch (error) {
    if (!committed) await removeEvidence(stored);
    throw error;
  }
}));
