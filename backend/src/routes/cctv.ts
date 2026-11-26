import express, { Router } from 'express';
import { createHash } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import path from 'node:path';
import { authenticate, authorize } from '../middleware/auth.js';
import { Incident, publicIncident } from '../models/incident.js';
import { User, Officer, Department } from '../models/index.js';
import { evidencePath, removeEvidence, storeEvidence, validateEvidence } from '../services/evidence.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const cctvRouter = Router();
cctvRouter.use(authenticate, authorize('ADMIN'));
const objectId = z.string().regex(/^[a-f0-9]{24}$/);
const metadataSchema = z.object({ clientRequestId: z.string().uuid(), cameraId: z.string().trim().min(2).max(80), recordedAt: z.string().datetime(),
  location: z.object({ label: z.string().trim().min(3).max(180), latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180) }).strict(),
  duration: z.number().finite().min(1).max(60), frames: z.array(z.object({ time: z.number().finite().min(0).max(60), pixels: z.string().length(768).regex(/^[A-Za-z0-9+/]+$/) }).strict()).min(3).max(121),
}).strict().refine(value => value.frames[0]!.time <= .1 && value.frames.at(-1)!.time >= value.duration - .6 && value.frames.every((frame, i) => frame.time <= value.duration && (i === 0 || (frame.time > value.frames[i - 1]!.time && frame.time - value.frames[i - 1]!.time <= 1.1))), 'Samples must cover the uploaded clip in timestamp order.');
const uploadLimit = rateLimit({ windowMs: 3600000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { message: 'Video upload limit reached. Please try again later.' } });
cctvRouter.post('/analyze', uploadLimit, express.raw({ type: 'multipart/form-data', limit: '22mb' }), asyncHandler(async (req, res) => {
  if (!Buffer.isBuffer(req.body)) throw new ApiError(415, 'Upload a video and its extracted frame samples.');
  let form: FormData; try { form = await new Response(new Uint8Array(req.body), { headers: { 'Content-Type': req.headers['content-type']! } }).formData(); } catch { throw new ApiError(400, 'The video form could not be read.'); }
  if ([...form.keys()].some(key => !['metadata', 'video'].includes(key)) || form.getAll('metadata').length !== 1 || form.getAll('video').length !== 1) throw new ApiError(400, 'Attach one video with one metadata record.');
  let parsed: unknown; try { parsed = JSON.parse(String(form.get('metadata'))); } catch { throw new ApiError(400, 'Video metadata is invalid.'); }
  const metadata = metadataSchema.parse(parsed); const file = form.get('video'); if (!file || typeof file === 'string') throw new ApiError(400, 'A video file is required.');
  const video = await validateEvidence(file, 'video'); const hash = createHash('sha256').update(JSON.stringify({ metadata, video: video.hash })).digest('hex');
  const key = { createdBy: req.currentUser!._id, clientRequestId: metadata.clientRequestId };
  const existing = await Incident.findOne(key).select('+requestHash');
  if (existing) { if (existing.requestHash !== hash) throw new ApiError(409, 'This video request was already saved with different data.'); res.json({ incident: publicIncident(existing) }); return; }
  const stored = await storeEvidence([video]);
  try { const item = await Incident.create({ ...key, ...metadata, requestHash: hash, video: stored[0] }); res.status(201).json({ incident: publicIncident(item) }); }
  catch (error) { await removeEvidence(stored); if ((error as { code?: number }).code === 11000) { const replay = await Incident.findOne(key).select('+requestHash'); if (replay?.requestHash === hash) { res.json({ incident: publicIncident(replay) }); return; } throw new ApiError(409, 'This upload reference already exists.'); } throw error; }
}));
cctvRouter.get('/incidents', asyncHandler(async (req, res) => {
  const query = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), view: z.enum(['all', 'pending', 'confirmed', 'dismissed', 'failed']).default('all') }).strict().parse(req.query);
  const filter = query.view === 'pending' ? { state: 'COMPLETE', review: null } : query.view === 'failed' ? { state: 'FAILED' } : ['confirmed', 'dismissed'].includes(query.view) ? { 'review.decision': query.view.toUpperCase() } : {};
  const [items, total] = await Promise.all([Incident.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * 12).limit(12), Incident.countDocuments(filter)]);
  res.json({ incidents: items.map(publicIncident), total, page: query.page, pages: Math.ceil(total / 12) });
}));
cctvRouter.get('/incidents/:id', asyncHandler(async (req, res) => { const item = await Incident.findById(objectId.parse(req.params.id)); if (!item) throw new ApiError(404, 'Video review not found.'); res.json({ incident: publicIncident(item) }); }));
cctvRouter.get('/incidents/:id/video', asyncHandler(async (req, res, next) => {
  const item = await Incident.findById(objectId.parse(req.params.id)); if (!item?.video?.storageKey) throw new ApiError(404, 'Video not found.');
  res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Content-Disposition', 'inline');
  res.sendFile(item.video.storageKey, { root: path.dirname(evidencePath(item.video.storageKey)), cacheControl: false, headers: { 'Content-Type': item.video.mimeType || 'video/mp4', 'X-Content-Type-Options': 'nosniff' } }, error => { if (error) next(new ApiError((error as { status?: number }).status === 416 ? 416 : 404, 'The video file or requested range is unavailable.')); });
}));
cctvRouter.post('/incidents/:id/retry', asyncHandler(async (req, res) => {
  z.object({}).strict().parse(req.body || {}); const item = await Incident.findById(objectId.parse(req.params.id)); if (!item) throw new ApiError(404, 'Video review not found.');
  await Incident.updateOne({ _id: item._id, state: 'FAILED', review: null }, { $set: { state: 'PENDING', error: null } }); res.json({ incident: publicIncident((await Incident.findById(item._id))!) });
}));
cctvRouter.post('/incidents/:id/action', asyncHandler(async (req, res) => {
  const body = z.object({ requestId: z.string().uuid(), expectedVersion: z.number().int().min(0), action: z.enum(['CONFIRM', 'DISMISS', 'ALERT']), notes: z.string().trim().min(10).max(2000) }).strict().parse(req.body);
  const item = await Incident.findById(objectId.parse(req.params.id)).select('+commands'); if (!item) throw new ApiError(404, 'Video review not found.');
  const hash = createHash('sha256').update(JSON.stringify({ user: req.currentUser!._id.toString(), body })).digest('hex');
  const previous = item.commands.find(entry => entry.requestId === body.requestId); if (previous) { if (previous.hash !== hash) throw new ApiError(409, 'This action reference was used for a different review.'); res.json({ incident: publicIncident(item) }); return; }
  if (item.version !== body.expectedVersion || item.state !== 'COMPLETE') throw new ApiError(409, 'The video record changed or analysis is unfinished. Refresh before reviewing.');
  const now = new Date(); let changes: Record<string, unknown>; const notices = [];
  if (body.action === 'ALERT') {
    if (item.review?.decision !== 'CONFIRMED' || item.alertAt) throw new ApiError(409, 'Only a confirmed, unalerted incident can generate an alert.');
    const departments = await Department.find({ categories: 'Accident' }).select('_id');
    const officers = await Officer.find({ active: true, departmentId: { $in: departments.map(department => department._id) } });
    const recipients = await User.find({ active: true, $or: [{ role: 'ADMIN' }, { role: 'OFFICER', _id: { $in: officers.map(officer => officer.userId) } }] }).select('_id role');
    if (!recipients.length) throw new ApiError(409, 'No active in-app recipients are configured.');
    notices.push({ key: `incident-alert:${item._id}`, type: 'CCTV_ALERT', title: `Reviewed incident · ${item.cameraId}`, message: `An administrator confirmed an incident at ${item.location!.label}. In-app alert only; no emergency dispatch.`, createdAt: now,
      recipients: recipients.map(user => ({ userId: user._id, path: user.role === 'ADMIN' ? `/admin/cctv/${item._id}` : '/officer/notifications' })) });
    changes = { alertAt: now, alertNotes: body.notes, alertByName: req.currentUser!.name };
  } else {
    if (item.review) throw new ApiError(409, 'This video already has a final review.');
    changes = { review: { decision: body.action === 'CONFIRM' ? 'CONFIRMED' : 'DISMISSED', notes: body.notes, at: now, by: req.currentUser!._id, name: req.currentUser!.name } };
  }
  const saved = await Incident.findOneAndUpdate({ _id: item._id, version: body.expectedVersion, state: 'COMPLETE' }, { $set: changes, $inc: { version: 1 }, $push: { commands: { requestId: body.requestId, hash }, notificationOutbox: { $each: notices } } }, { new: true });
  if (!saved) { const latest = await Incident.findById(item._id).select('+commands'); if (latest?.commands.some(entry => entry.requestId === body.requestId && entry.hash === hash)) { res.json({ incident: publicIncident(latest) }); return; } throw new ApiError(409, 'Another review changed this record. Refresh before continuing.'); }
  res.json({ incident: publicIncident(saved) });
}));
