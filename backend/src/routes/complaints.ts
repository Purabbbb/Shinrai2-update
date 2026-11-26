import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { complaintNotices, notifyCommittedComplaint } from '../services/notifications.js';
import path from 'node:path';
import express, { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { CATEGORIES, STATUSES, Complaint, Counter, publicComplaint } from '../models/complaint.js';
import { evidencePath, MAX_IMAGES, removeEvidence, storeEvidence, validateEvidence, type EvidenceInput } from '../services/evidence.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
import { queueAnalysis } from '../services/intelligence.js';
import { linkReport, presentComplaints, relatedReports } from '../services/related.js';
import { complaintVisibility, findReporterComplaint, findVisibleComplaint as findVisible } from '../services/complaintAccess.js';
import { pagedComplaints } from '../services/complaintQueries.js';

const submissionSchema = z.object({
  clientRequestId: z.string().uuid('A valid submission reference is required.'),
  hashtags: z.array(z.string().regex(/^[a-zA-Z0-9_]{1,32}$/)).max(8).optional(),
  title: z.string().trim().min(5, 'Add a title of at least 5 characters.').max(120),
  description: z.string().trim().min(20, 'Describe the issue in at least 20 characters.').max(5000),
  category: z.enum(CATEGORIES).nullable().optional().default(null),
  location: z.object({
    label: z.string().trim().min(3, 'Add a street, area, or nearby landmark.').max(180),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    source: z.enum(['GPS', 'MAP', 'MANUAL']),
    accuracyMeters: z.number().finite().min(0).max(10000000).nullable().optional().default(null),
  }).strict(),
}).strict();

async function parseSubmission(req: Request) {
  if (req.is('application/json')) return { input: submissionSchema.parse(req.body), files: [] as EvidenceInput[] };
  if (!req.is('multipart/form-data') || !Buffer.isBuffer(req.body)) throw new ApiError(415, 'Submit JSON or multipart form data.');
  let form: FormData;
  try { form = await new Response(new Uint8Array(req.body), { headers: { 'Content-Type': req.headers['content-type']! } }).formData(); }
  catch { throw new ApiError(400, 'The uploaded form could not be read. Please try again.'); }
  const allowed = new Set(['clientRequestId', 'title', 'description', 'category', 'location', 'hashtags', 'images', 'video']);
  for (const key of form.keys()) if (!allowed.has(key)) throw new ApiError(400, `Unexpected form field: ${key.slice(0, 40)}.`);
  const fields: Record<string, unknown> = {};
  for (const key of ['clientRequestId', 'title', 'description', 'category', 'location', 'hashtags']) {
    const values = form.getAll(key);
    if (values.length > 1 || values.some(value => typeof value !== 'string')) throw new ApiError(400, `Invalid ${key} field.`);
    fields[key] = values[0];
  }
  try { fields.location = JSON.parse(String(fields.location)); } catch { throw new ApiError(400, 'A valid location is required.'); }
  if (fields.hashtags !== undefined) { try { fields.hashtags = JSON.parse(String(fields.hashtags)); } catch { throw new ApiError(400, 'Invalid hashtags.'); } }
  if (!fields.category) fields.category = null;
  const input = submissionSchema.parse(fields);
  const images = form.getAll('images');
  const videos = form.getAll('video');
  if (images.length > MAX_IMAGES || videos.length > 1) throw new ApiError(400, 'Attach up to 3 images and 1 video per complaint.');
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
const uploadLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { message: 'Too many submissions. Please try again later.' } });

complaintRouter.post('/', authorize('CITIZEN', 'OFFICER'), uploadLimit, express.raw({ type: 'multipart/form-data', limit: '36mb' }), asyncHandler(async (req, res) => {
  const { input, files } = await parseSubmission(req);
  const citizenId = req.currentUser!._id;
  const requestHash = createHash('sha256').update(JSON.stringify({ input, files: files.map(file => ({ name: file.originalName, mime: file.mimeType, hash: file.hash })) })).digest('hex');
  const replay = await Complaint.findOne({ citizenId, clientRequestId: input.clientRequestId }).select('+requestHash');
  if (replay) {
    if (replay.requestHash !== requestHash) throw new ApiError(409, 'This submission was already received with different details. Check My complaints before submitting again.');
    res.json({ complaint: publicComplaint(replay), replayed: true }); return;
  }
  const media = await storeEvidence(files);
  try {
    const counter = await Counter.findOneAndUpdate({ _id: 'complaints' }, { $inc: { value: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: false });
    const id = new mongoose.Types.ObjectId(); const reference = `SHN-${1000 + counter!.value}`;
    const now = new Date();
    const notificationOutbox = await complaintNotices({ _id: id, complaintId: reference, citizenId, officerId: null,
      title: input.title, category: input.category, location: { label: input.location.label }, status: 'SUBMITTED', createdAt: now }, ['SUBMITTED'], now);
    const complaint = await Complaint.create({ _id: id, notificationOutbox, createdAt: now,
      complaintId: `SHN-${1000 + counter!.value}`, citizenId, clientRequestId: input.clientRequestId, requestHash,
      hashtags: input.hashtags || [], title: input.title, description: input.description, category: input.category, reportedCategory: input.category,
      location: { label: input.location.label, source: input.location.source, accuracyMeters: input.location.source === 'GPS' ? input.location.accuracyMeters : null,
        point: { type: 'Point', coordinates: [input.location.longitude, input.location.latitude] } },
      media, events: [{ type: 'SUBMITTED', message: 'Your complaint and evidence were received.', actorId: citizenId, createdAt: now }],
    });
    // Notify every active admin immediately after commit; failed delivery stays in the outbox.
    await notifyCommittedComplaint(complaint._id);
    res.status(201).json({ complaint: publicComplaint(complaint), replayed: false });
  } catch (error) {
    await removeEvidence(media);
    if ((error as { code?: number }).code === 11000) {
      const existing = await Complaint.findOne({ citizenId, clientRequestId: input.clientRequestId }).select('+requestHash');
      if (existing?.requestHash === requestHash) { res.json({ complaint: publicComplaint(existing), replayed: true }); return; }
      if (existing) throw new ApiError(409, 'A complaint already exists for this submission. Check My complaints.');
    }
    throw error;
  }
}));

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  search: z.string().trim().max(100).optional(),
  category: z.enum([...CATEGORIES, 'Uncategorized']).optional(),
  status: z.enum(STATUSES).optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
}).strict();

complaintRouter.get('/', authorize('CITIZEN', 'ADMIN', 'OFFICER'), asyncHandler(async (req, res) => {
  const query = querySchema.parse(req.query);
  const filter: Record<string, unknown> = { ...complaintVisibility(req) };
  if (query.category) filter.category = query.category === 'Uncategorized' ? null : query.category;
  if (query.search) {
    const search = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['complaintId', 'title', 'location.label'].map(field => ({ [field]: { $regex: search, $options: 'i' } }));
  }
  const order = query.sort === 'oldest' ? 1 : -1;
  res.json(await pagedComplaints(filter, query.page, query.limit, { createdAt: order, _id: order }, query.status ? { _status: query.status } : {}, true));
}));

complaintRouter.get('/:id', authorize('CITIZEN', 'ADMIN', 'OFFICER'), asyncHandler(async (req, res) => {
  res.json({ complaint: (await presentComplaints([await findVisible(req)]))[0] });
}));

const analysisLimit = rateLimit({ windowMs: 60000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { message: 'Too many analysis requests. Please wait a minute.' } });
complaintRouter.post('/:id/analyze', authorize('CITIZEN', 'ADMIN', 'OFFICER'), analysisLimit, asyncHandler(async (req, res) => {
  const body = z.object({ refresh: z.boolean().optional().default(false) }).strict().parse(req.body || {});
  const complaint = await queueAnalysis(await findReporterComplaint(req), body.refresh);
  res.status(['PENDING', 'RUNNING'].includes(complaint.analysisState) ? 202 : 200).json({ complaint: (await presentComplaints([complaint]))[0] });
}));

complaintRouter.get('/:id/similar', authorize('CITIZEN', 'ADMIN', 'OFFICER'), asyncHandler(async (req, res) => {
  res.json({ reports: await relatedReports(await findReporterComplaint(req)) });
}));

complaintRouter.post('/:id/upvote', authorize('CITIZEN', 'OFFICER'), asyncHandler(async (req, res) => {
  const body = z.object({ parentComplaintId: z.string().regex(/^SHN-\d{4,}$/) }).strict().parse(req.body);
  const visible = await findReporterComplaint(req);
  const complaint = await linkReport(visible._id, req.currentUser!._id, body.parentComplaintId);
  res.json({ complaint: (await presentComplaints([complaint]))[0] });
}));

complaintRouter.get('/:id/media/:mediaId', authorize('CITIZEN', 'ADMIN', 'OFFICER'), asyncHandler(async (req, res, next) => {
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
