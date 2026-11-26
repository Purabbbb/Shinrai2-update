import express, { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { Complaint, STATUSES } from '../models/complaint.js';
import { Officer, User } from '../models/index.js';
import { currentOfficer, findVisibleComplaint } from '../services/complaintAccess.js';
import { availableOfficers, checkVersion, commandHash, commitWork, replayCommand } from '../services/work.js';
import { presentComplaints } from '../services/related.js';
import { removeEvidence, storeEvidence, validateEvidence } from '../services/evidence.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
import { pagedComplaints } from '../services/complaintQueries.js';
import { publicReports } from '../services/community.js';

export const workRouter = Router();
const adminAccess = [authenticate, authorize('ADMIN')];
const officerAccess = [authenticate, authorize('OFFICER')];
const commandFields = { requestId: z.string().uuid(), expectedVersion: z.number().int().min(0) };
const listFields = { page: z.coerce.number().int().min(1).max(10000).default(1), search: z.string().trim().max(100).default(''),
  priority: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional() };
function searchFilter(search: string) {
  if (!search) return {};
  const literal = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { $or: ['complaintId', 'title', 'location.label'].map(field => ({ [field]: { $regex: literal, $options: 'i' } })) };
}
async function list(filter: Record<string, unknown>, page: number, sort: Record<string, 1 | -1>) {
  return pagedComplaints(filter, page, 12, sort.urgencyScore ? { _priorityRank: -1, ...sort } : sort);
}

workRouter.get('/admin/assignments', ...adminAccess, asyncHandler(async (req, res) => {
  const query = z.object({ ...listFields, view: z.enum(['waiting', 'assigned']).default('waiting') }).strict().parse(req.query);
  const result = await list({ parentComplaintId: null, analysisState: 'COMPLETE', ...(query.view === 'waiting' ? { officerId: null, status: 'AI_ANALYZED' } : { officerId: { $ne: null }, status: { $ne: 'RESOLVED' } }),
    ...(query.priority ? { urgencyLevel: query.priority } : {}), ...searchFilter(query.search) }, query.page, { urgencyScore: -1, slaDeadline: 1, createdAt: 1, _id: 1 });
  res.json({ ...result, officers: await availableOfficers() });
}));

// Includes reports before AI completes: no newly submitted issue is hidden from admins.
workRouter.get('/admin/workflow', ...adminAccess, asyncHandler(async (req, res) => {
  const query = z.object({ ...listFields, view: z.enum(['unassigned', 'assigned', 'resolved']).default('unassigned') }).strict().parse(req.query);
  const scopes = {
    unassigned: { officerId: null, status: { $ne: 'RESOLVED' } },
    assigned: { officerId: { $ne: null }, status: { $ne: 'RESOLVED' } },
    resolved: { status: 'RESOLVED' },
  };
  const [records, unassigned, assigned, resolved, officers] = await Promise.all([
    list({ parentComplaintId: null, ...scopes[query.view], ...searchFilter(query.search), ...(query.priority ? { urgencyLevel: query.priority } : {}) }, query.page, { createdAt: -1, _id: -1 }),
    ...Object.values(scopes).map(scope => Complaint.countDocuments({ parentComplaintId: null, ...scope })),
    availableOfficers(),
  ]);
  res.json({ ...records, counts: { unassigned, assigned, resolved }, officers });
}));

workRouter.get('/officer/tasks', ...officerAccess, asyncHandler(async (req, res) => {
  const officer = await currentOfficer(req);
  const query = z.object({ ...listFields, status: z.enum(['ACTIVE', 'ALL', ...STATUSES]).default('ACTIVE'),
    sort: z.enum(['priority', 'deadline', 'newest']).default('priority') }).strict().parse(req.query);
  res.json(await list({ officerId: officer._id, ...(query.status === 'ACTIVE' ? { status: { $ne: 'RESOLVED' } } : query.status === 'ALL' ? {} : { status: query.status }),
    ...(query.priority ? { urgencyLevel: query.priority } : {}), ...searchFilter(query.search) }, query.page,
  query.sort === 'newest' ? { assignedAt: -1, _id: -1 } : query.sort === 'deadline' ? { slaDeadline: 1, _id: 1 } : { urgencyScore: -1, slaDeadline: 1, _id: 1 }));
}));

// Department intake and city browsing expose the same public projection as the community.
// Only assigned tasks unlock private case details and field-work mutations.
workRouter.get('/officer/intake', ...officerAccess, asyncHandler(async (req, res) => {
  const officer = await currentOfficer(req);
  const query = z.object({ page: listFields.page, search: listFields.search, scope: z.enum(['department', 'city']).default('department') }).strict().parse(req.query);
  const filter = { ...(query.scope === 'department' ? { departmentId: officer.departmentId, officerId: null, parentComplaintId: null, status: { $ne: 'RESOLVED' } } : {}), ...searchFilter(query.search) };
  const [records, total] = await Promise.all([
    Complaint.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * 6).limit(6), Complaint.countDocuments(filter),
  ]);
  const reports = await publicReports(records, req.currentUser!._id);
  res.json({ reports: reports.map((report, i) => ({ ...report, canClaim: records[i]!.status === 'AI_ANALYZED' && !records[i]!.officerId, canWork: !!records[i]!.officerId?.equals(officer._id) })), total, page: query.page, pages: Math.ceil(total / 6) });
}));

// Officers may claim an unassigned report only from their own routed department.
// commitWork performs the versioned conditional write, so two officers cannot claim
// the same complaint successfully when requests arrive at the same time.
workRouter.post('/officer/intake/:id/claim', ...officerAccess, asyncHandler(async (req, res) => {
  const body = z.object(commandFields).strict().parse(req.body);
  const officer = await currentOfficer(req);
  const complaint = await Complaint.findOne({ complaintId: req.params.id }).select('+workRequests');
  if (!complaint) throw new ApiError(404, 'This report could not be found.');
  const user = await User.findOne({ _id: officer.userId, active: true, role: 'OFFICER' });
  if (!user) throw new ApiError(403, 'Your officer account is inactive. Contact an administrator.');
  if (complaint.parentComplaintId || complaint.analysisState !== 'COMPLETE' || complaint.status !== 'AI_ANALYZED')
    throw new ApiError(409, 'Only an analyzed, unassigned report can be claimed.');
  if (complaint.officerId) throw new ApiError(409, 'This report has already been claimed.');
  if (!complaint.departmentId?.equals(officer.departmentId)) throw new ApiError(403, 'This report belongs to another department.');
  const hash = commandHash(req.currentUser!._id.toString(), { kind: 'CLAIM', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);
  const result = await commitWork(complaint, body, hash,
    { officerId: officer._id, officerName: user.name, assignedAt: new Date(), status: 'ASSIGNED' },
    [{ type: 'ASSIGNED', message: `${user.name} claimed this report for ${complaint.departmentName}.`, actorId: req.currentUser!._id }]);
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

workRouter.get('/officer/tasks/:id', ...officerAccess, asyncHandler(async (req, res) => {
  // Reading a personal citizen case never unlocks the officer work screen.
  res.json({ complaint: (await presentComplaints([await findVisibleComplaint(req, true)]))[0] });
}));

workRouter.post('/complaints/:id/assign', ...adminAccess, asyncHandler(async (req, res) => {
  const body = z.object({ ...commandFields, officerId: z.string().regex(/^[a-f0-9]{24}$/) }).strict().parse(req.body);
  const complaint = await findVisibleComplaint(req, true);
  const hash = commandHash(req.currentUser!._id.toString(), { kind: 'ASSIGN', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);
  if (complaint.parentComplaintId || complaint.analysisState !== 'COMPLETE' || !['AI_ANALYZED', 'ASSIGNED'].includes(complaint.status))
    throw new ApiError(409, 'Only analyzed independent reports or unaccepted assignments can be assigned.');
  const officer = await Officer.findOne({ _id: body.officerId, active: true });
  const user = officer ? await User.findOne({ _id: officer.userId, active: true, role: 'OFFICER' }) : null;
  if (!officer || !user) throw new ApiError(400, 'Choose an active officer.');
  if (!complaint.departmentId || !complaint.departmentId.equals(officer.departmentId)) throw new ApiError(400, 'Choose an officer from the routed department.');
  if (complaint.officerId?.equals(officer._id)) throw new ApiError(409, 'This officer already has the assignment.');
  const reassigned = !!complaint.officerId;
  const result = await commitWork(complaint, body, hash, { officerId: officer._id, officerName: user.name, assignedAt: new Date(), status: 'ASSIGNED' },
    [{ type: reassigned ? 'REASSIGNED' : 'ASSIGNED', message: `${reassigned ? 'Reassigned' : 'Assigned'} to ${user.name} in ${complaint.departmentName}.`, actorId: req.currentUser!._id }]);
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

workRouter.post('/complaints/:id/work', ...officerAccess, asyncHandler(async (req, res) => {
  const body = z.object({ ...commandFields, action: z.enum(['ACCEPT', 'START', 'NOTE', 'SUBMIT_RESOLUTION']), notes: z.string().trim().max(3000).optional() }).strict().parse(req.body);
  const complaint = await findVisibleComplaint(req, true);
  const hash = commandHash(req.currentUser!._id.toString(), { kind: 'WORK', ...body });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);
  const actorId = req.currentUser!._id;
  let changes: Record<string, unknown> = {};
  let events: { type: string; message: string; actorId: typeof actorId; createdAt?: Date }[];
  if (body.action === 'ACCEPT') {
    if (complaint.status !== 'ASSIGNED') throw new ApiError(409, 'Only a new assignment can be accepted.');
    changes.status = 'OFFICER_ACCEPTED'; events = [{ type: 'OFFICER_ACCEPTED', message: `${req.currentUser!.name} accepted the assignment.`, actorId }];
  } else if (body.action === 'START') {
    if (complaint.status !== 'OFFICER_ACCEPTED') throw new ApiError(409, 'Accept the assignment before starting work.');
    if (!complaint.workEvidence.some(item => item.stage === 'BEFORE')) throw new ApiError(400, 'Upload a before photo before starting work.');
    changes.status = 'IN_PROGRESS'; events = [{ type: 'IN_PROGRESS', message: 'The assigned officer started work on this issue.', actorId }];
  } else if (body.action === 'NOTE') {
    if (!['OFFICER_ACCEPTED', 'IN_PROGRESS'].includes(complaint.status)) throw new ApiError(409, 'Work notes can be added after acceptance and before resolution submission.');
    if (!body.notes || body.notes.length < 5 || body.notes.length > 2000) throw new ApiError(400, 'Write a work note between 5 and 2000 characters.');
    if (complaint.events.filter(item => item.type === 'WORK_NOTE').length >= 50) throw new ApiError(409, 'This task has reached the prototype limit of 50 work notes.');
    events = [{ type: 'WORK_NOTE', message: body.notes, actorId }];
  } else {
    if (complaint.status !== 'IN_PROGRESS') throw new ApiError(409, 'Start work before submitting a resolution.');
    if (!body.notes || body.notes.length < 20) throw new ApiError(400, 'Describe the resolution in at least 20 characters.');
    if (!['BEFORE', 'AFTER'].every(stage => complaint.workEvidence.some(item => item.stage === stage))) throw new ApiError(400, 'Both before and after photos are required.');
    const now = new Date();
    changes = { status: 'VERIFICATION_PENDING', resolution: { notes: body.notes, submittedAt: now, submittedBy: actorId } };
    events = [{ type: 'RESOLUTION_SUBMITTED', message: 'The officer submitted before/after evidence and resolution notes.', actorId, createdAt: now },
      { type: 'VERIFICATION_PENDING', message: 'Resolution is awaiting administrator verification. This complaint is still open.', actorId, createdAt: now }];
  }
  const result = await commitWork(complaint, body, hash, changes, events);
  res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
}));

workRouter.post('/complaints/:id/work-evidence', ...officerAccess, express.raw({ type: 'multipart/form-data', limit: '6mb' }), asyncHandler(async (req, res) => {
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
  const rework = complaint.status === 'IN_PROGRESS' && complaint.resolutionReviews.at(-1)?.decision === 'REJECTED';
  if (!rework && complaint.status !== (body.stage === 'BEFORE' ? 'OFFICER_ACCEPTED' : 'IN_PROGRESS')) throw new ApiError(409,
    body.stage === 'BEFORE' ? 'Upload the before photo after acceptance and before starting work.' : 'Upload the after photo while work is in progress.');
  const stored = await storeEvidence([input]);
  let committed = false;
  try {
    const previous = complaint.workEvidence.filter(item => item.stage === body.stage);
    const workEvidence = [...complaint.workEvidence.filter(item => item.stage !== body.stage).map(item => item.toObject()),
      { ...stored[0]!, stage: body.stage, uploadedBy: req.currentUser!._id, createdAt: new Date() }];
    const result = await commitWork(complaint, body, hash, { workEvidence },
      [{ type: `${body.stage}_EVIDENCE_UPLOADED`, message: `${body.stage === 'BEFORE' ? 'Before' : 'After'} photo ${previous.length ? 'replaced' : 'uploaded'} by the assigned officer.`, actorId: req.currentUser!._id }]);
    committed = result.applied;
    if (committed) await removeEvidence(previous.filter(file => !complaint.resolutionReviews.some(review => review.evidence.some(archived => archived.storageKey === file.storageKey)))); else await removeEvidence(stored);
    res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
  } catch (error) { if (!committed) await removeEvidence(stored); throw error; }
}));
