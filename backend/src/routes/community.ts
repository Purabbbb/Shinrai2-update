import { createHash } from 'node:crypto';
import path from 'node:path';
import mongoose from 'mongoose';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { authenticate, clearSession } from '../middleware/auth.js';
import { config } from '../config.js';
import { Complaint, CATEGORIES } from '../models/complaint.js';
import { User } from '../models/index.js';
import { CommunityComment, CommunityFollow, CommunityReaction } from '../models/community.js';
import { publicAuthor, publicComments, publicReports, reactionData } from '../services/community.js';
import { deliverNotices } from '../services/notifications.js';
import { evidencePath } from '../services/evidence.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
const oid = z.string().regex(/^[a-f0-9]{24}$/); const pagination = { page: z.coerce.number().int().min(1).max(10000).default(1) };
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const communityRouter = Router();
// Browsing is public; personalization still validates a supplied session on every request.
communityRouter.use((req, res, next) => {
  if (!req.headers.cookie?.split(';').some(value => value.trim().startsWith(`${config.cookieName}=`))) { next(); return; }
  authenticate(req, res, error => {
    // Expired sessions may still browse public reports; mutations still require a valid session.
    if (error instanceof ApiError && error.status === 401 && ['GET', 'HEAD'].includes(req.method)) { clearSession(res); next(); }
    else next(error);
  });
});
const mutationLimit = rateLimit({ windowMs: 60000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false, message: { message: 'Please pause for a moment before posting again.' } });
async function report(reference: string) { const item = /^SHN-\d{4,}$/.test(reference) ? await Complaint.findOne({ complaintId: reference }) : null; if (!item) throw new ApiError(404, 'Report not found.'); return item; }
communityRouter.get('/reports', asyncHandler(async (req, res) => {
  const query = z.object({ ...pagination, search: z.string().trim().max(100).default(''), area: z.string().trim().max(100).default(''), category: z.enum([...CATEGORIES, 'Uncategorized']).optional(),
    status: z.enum(['OPEN', 'PENDING', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED']).optional(), author: oid.optional(),
    latitude: z.coerce.number().finite().min(-90).max(90).optional(), longitude: z.coerce.number().finite().min(-180).max(180).optional(),
  }).strict().refine(value => (value.latitude === undefined) === (value.longitude === undefined), 'Supply both coordinates.').parse(req.query);
  const filter: Record<string, unknown> = { ...(query.author ? { citizenId: new mongoose.Types.ObjectId(query.author) } : {}) };
  // A newly submitted category is visible and filterable before asynchronous analysis completes.
  if (query.category) filter.$expr = { $eq: [{ $ifNull: ['$category', { $ifNull: ['$reportedCategory', 'Uncategorized'] }] }, query.category] };
  if (query.search) filter.$or = ['title', 'description', 'complaintId', 'hashtags', 'location.label'].map(key => ({ [key]: { $regex: literal(query.search), $options: 'i' } }));
  if (query.area) filter['location.label'] = { $regex: literal(query.area), $options: 'i' };
  if (query.latitude !== undefined) filter['location.point'] = { $geoWithin: { $centerSphere: [[query.longitude, query.latitude], 5000 / 6371000] } };
  const status = query.status === 'OPEN' ? { $ne: 'RESOLVED' } : query.status === 'PENDING' ? { $in: ['SUBMITTED', 'AI_ANALYZED'] } : query.status === 'ASSIGNED' ? { $in: ['ASSIGNED', 'OFFICER_ACCEPTED'] } : query.status === 'IN_PROGRESS' ? { $in: ['IN_PROGRESS', 'VERIFICATION_PENDING', 'RESOLUTION_SUBMITTED'] } : query.status;
  // Read through duplicate roots so public filters agree with every role dashboard.
  const results = await Complaint.aggregate([{ $match: filter }, { $lookup: { from: 'complaints', localField: 'parentComplaintId', foreignField: '_id', as: '_root' } },
    { $set: { _status: { $ifNull: [{ $arrayElemAt: ['$_root.status', 0] }, '$status'] } } }, ...(status ? [{ $match: { _status: status } }] : []),
    { $facet: { items: [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: (query.page - 1) * 12 }, { $limit: 12 }, { $project: { _id: 1 } }], total: [{ $count: 'count' }] } }]);
  const ids = results[0].items.map((item: any) => item._id); const records = await Complaint.find({ _id: { $in: ids } }).sort({ createdAt: -1, _id: -1 }); const total = results[0].total[0]?.count || 0;
  res.json({ reports: await publicReports(records, req.currentUser?._id), total, page: query.page, pages: Math.ceil(total / 12) });
}));
communityRouter.get('/discover', asyncHandler(async (_req, res) => {
  const categories = await Complaint.aggregate([{ $group: { _id: { $ifNull: ['$category', '$reportedCategory'] }, count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }]);
  res.json({ categories: categories.map(item => ({ name: item._id || 'Uncategorized', count: item.count })), total: categories.reduce((sum, item) => sum + item.count, 0) });
}));
communityRouter.get('/reports/:id', asyncHandler(async (req, res) => res.json({ report: (await publicReports([await report(String(req.params.id))], req.currentUser?._id))[0] })));
communityRouter.get('/reports/:id/media/:mediaId', asyncHandler(async (req, res, next) => {
  const item = await report(String(req.params.id)); const media = item.media.find(file => file._id.toString() === req.params.mediaId);
  // Only original public uploads are exposed here. Internal BEFORE/AFTER/review files stay protected.
  if (!media) throw new ApiError(404, 'Public media not found.');
  res.setHeader('Content-Disposition', `inline; filename="report.${media.storageKey.split('.').pop()}"`);
  res.sendFile(media.storageKey, { root: path.dirname(evidencePath(media.storageKey)), cacheControl: false, dotfiles: 'deny', headers: { 'Content-Type': media.mimeType, 'X-Content-Type-Options': 'nosniff' } }, error => {
    if (error) next((error as NodeJS.ErrnoException).code === 'ENOENT' ? new ApiError(404, 'This upload is unavailable.') : error);
  });
}));
communityRouter.get('/reports/:id/comments', asyncHandler(async (req, res) => {
  const item = await report(String(req.params.id)); const query = z.object(pagination).strict().parse(req.query);
  const [records, total] = await Promise.all([CommunityComment.find({ complaintId: item._id }).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * 20).limit(20), CommunityComment.countDocuments({ complaintId: item._id })]);
  res.json({ comments: await publicComments(records, req.currentUser?._id), total, page: query.page, pages: Math.ceil(total / 20) });
}));
communityRouter.post('/reports/:id/comments', authenticate, mutationLimit, asyncHandler(async (req, res) => {
  const body = z.object({ clientRequestId: z.string().uuid(), body: z.string().trim().min(1).max(2000), parentId: oid.nullable().default(null) }).strict().parse(req.body);
  const item = await report(String(req.params.id)); const actor = req.currentUser!; const hash = createHash('sha256').update(JSON.stringify({ ...body, complaintId: item._id.toString() })).digest('hex');
  let saved = await CommunityComment.findOne({ userId: actor._id, clientRequestId: body.clientRequestId }).select('+requestHash');
  if (!saved) {
    const parent = body.parentId ? await CommunityComment.findOne({ _id: body.parentId, complaintId: item._id }) : null;
    if (body.parentId && !parent) throw new ApiError(400, 'Reply to a comment on this report.');
    if (parent && parent.depth >= 4) throw new ApiError(400, 'This thread has reached four reply levels. Start a new comment.');
    const followers = await CommunityFollow.find({ complaintId: item._id, active: true }).select('userId');
    const recipients = [...new Set([String(item.citizenId), ...followers.map(value => String(value.userId)), ...(parent ? [String(parent.userId)] : [])])].filter(id => id !== String(actor._id));
    const users = await User.find({ _id: { $in: recipients }, active: true }).select('_id');
    const id = new mongoose.Types.ObjectId();
    try { saved = await CommunityComment.create({ _id: id, complaintId: item._id, userId: actor._id, parentId: parent?._id || null, depth: parent ? parent.depth + 1 : 0, body: body.body, clientRequestId: body.clientRequestId, requestHash: hash,
      // Comment + recipient intent commit together. Retries preserve one discussion notice per user.
      notificationOutbox: [{ key: `comment:${id}`, type: 'COMMUNITY_COMMENT', title: `New discussion on #${item.complaintId}`, message: `${actor.name} ${parent ? 'replied to the discussion' : 'commented on this report'}.`, recipients: users.map(user => ({ userId: user._id, path: `/community/reports/${item.complaintId}#comment-${id}` })) }],
    }); } catch (error) { if ((error as { code?: number }).code !== 11000) throw error; saved = await CommunityComment.findOne({ userId: actor._id, clientRequestId: body.clientRequestId }).select('+requestHash'); }
  }
  if (!saved || saved.requestHash !== hash) throw new ApiError(409, 'This comment reference was used with different text.');
  try { await deliverNotices(CommunityComment, saved._id); } catch { console.error('Discussion notification remains queued for retry.'); }
  res.status(200).json({ comment: (await publicComments([saved], actor._id))[0] });
}));
communityRouter.post('/reports/:id/follow', authenticate, mutationLimit, asyncHandler(async (req, res) => {
  const body = z.object({ active: z.boolean() }).strict().parse(req.body); const item = await report(String(req.params.id)); const filter = { complaintId: item._id, userId: req.currentUser!._id };
  try { await CommunityFollow.updateOne(filter, { $set: { active: body.active } }, { upsert: true }); } catch (error) { if ((error as { code?: number }).code !== 11000) throw error; await CommunityFollow.updateOne(filter, { $set: { active: body.active } }); }
  res.json({ following: body.active });
}));
communityRouter.post('/:kind/:id/like', authenticate, mutationLimit, asyncHandler(async (req, res) => {
  const body = z.object({ active: z.boolean() }).strict().parse(req.body); const kind = z.enum(['reports', 'comments']).parse(req.params.kind);
  const target = kind === 'reports' ? await report(String(req.params.id)) : await CommunityComment.findById(oid.parse(req.params.id)); if (!target) throw new ApiError(404, 'Comment not found.');
  const filter = { userId: req.currentUser!._id, targetId: target._id, targetType: kind === 'reports' ? 'REPORT' : 'COMMENT' };
  try { await CommunityReaction.updateOne(filter, { $set: { active: body.active } }, { upsert: true }); } catch (error) { if ((error as { code?: number }).code !== 11000) throw error; await CommunityReaction.updateOne(filter, { $set: { active: body.active } }); }
  res.json((await reactionData([target._id], kind === 'reports' ? 'REPORT' : 'COMMENT', req.currentUser!._id))(target._id));
}));
communityRouter.get('/profiles/:id', asyncHandler(async (req, res) => {
  const id = new mongoose.Types.ObjectId(oid.parse(req.params.id)); const user = await User.findOne({ _id: id, active: true }); if (!user) throw new ApiError(404, 'Profile not found.');
  const [reports, comments, resolved] = await Promise.all([Complaint.countDocuments({ citizenId: id }), CommunityComment.countDocuments({ userId: id }), Complaint.aggregate([{ $match: { citizenId: id } }, { $lookup: { from: 'complaints', localField: 'parentComplaintId', foreignField: '_id', as: '_root' } }, { $set: { outcome: { $ifNull: [{ $arrayElemAt: ['$_root.status', 0] }, '$status'] } } }, { $match: { outcome: 'RESOLVED' } }, { $count: 'count' }])]);
  res.json({ profile: { ...publicAuthor(user), bio: user.bio || '', joinedAt: user.createdAt, stats: { reports, comments, resolved: resolved[0]?.count || 0 } } });
}));
communityRouter.get('/profiles/:id/comments', asyncHandler(async (req, res) => {
  const query = z.object(pagination).strict().parse(req.query); const userId = oid.parse(req.params.id);
  const [records, total] = await Promise.all([CommunityComment.find({ userId }).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * 20).limit(20), CommunityComment.countDocuments({ userId })]);
  res.json({ comments: await publicComments(records, req.currentUser?._id), total, page: query.page, pages: Math.ceil(total / 20) });
}));
communityRouter.patch('/profile', authenticate, asyncHandler(async (req, res) => {
  const body = z.object({ bio: z.string().trim().max(240) }).strict().parse(req.body); await User.updateOne({ _id: req.currentUser!._id }, { $set: body }); res.json({ saved: true });
}));
