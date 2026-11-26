import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { NotificationDelivery } from '../models/notificationDelivery.js';
import { Notification } from '../models/notification.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
export const notificationRouter = Router();
notificationRouter.use(authenticate);
notificationRouter.get('/', asyncHandler(async (req, res) => {
  const query = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), unread: z.enum(['true', 'false']).optional() }).strict().parse(req.query);
  const owner = { userId: req.currentUser!._id }; const filter = { ...owner, ...(query.unread === 'true' ? { readAt: null } : {}) };
  const [items, total, unread] = await Promise.all([Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * 20).limit(20), Notification.countDocuments(filter), Notification.countDocuments({ ...owner, readAt: null })]);
  res.json({ notifications: items.map(item => ({ id: item._id.toString(), type: item.type, title: item.title, message: item.message, path: item.path, createdAt: item.createdAt, readAt: item.readAt,
    complaint: item.complaint, resolutionSummary: item.resolutionSummary })), total, unread, page: query.page, pages: Math.ceil(total / 20) });
}));
notificationRouter.post('/read-all', asyncHandler(async (req, res) => {
  const body = z.object({ before: z.string().datetime() }).strict().parse(req.body);
  const result = await Notification.updateMany({ userId: req.currentUser!._id, readAt: null, createdAt: { $lte: new Date(body.before) } }, { $set: { readAt: new Date() } });
  res.json({ updated: result.modifiedCount });
}));
notificationRouter.patch('/:id/read', asyncHandler(async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id); z.object({}).strict().parse(req.body || {});
  const item = await Notification.findOne({ _id: id, userId: req.currentUser!._id }); if (!item) throw new ApiError(404, 'Notification not found.');
  await Notification.updateOne({ _id: item._id, userId: req.currentUser!._id, readAt: null }, { $set: { readAt: new Date() } }); res.json({ read: true });
}));

// Operations endpoints expose delivery state without destination addresses or provider credentials.
notificationRouter.get('/deliveries', authorize('ADMIN'), asyncHandler(async (req, res) => {
  const query = z.object({ state: z.enum(['PENDING', 'RUNNING', 'SENT', 'FAILED', 'CANCELLED']).optional(), page: z.coerce.number().int().min(1).max(10000).default(1) }).strict().parse(req.query);
  const filter = query.state ? { state: query.state } : {};
  const [deliveries, total] = await Promise.all([NotificationDelivery.find(filter).select('channel state attempts nextAttemptAt lastError sentAt createdAt').sort({ createdAt: -1, _id: -1 }).skip((query.page - 1) * 25).limit(25), NotificationDelivery.countDocuments(filter)]);
  res.json({ deliveries, total, page: query.page });
}));
notificationRouter.post('/deliveries/:id/retry', authorize('ADMIN'), asyncHandler(async (req, res) => {
  z.object({}).strict().parse(req.body || {}); const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id);
  const job = await NotificationDelivery.findOneAndUpdate({ _id: id, state: 'FAILED' }, { $set: { state: 'PENDING', attempts: 0, nextAttemptAt: new Date(), lastError: null } });
  if (!job) throw new ApiError(409, 'Only a failed delivery can be retried.'); res.json({ queued: true });
}));
