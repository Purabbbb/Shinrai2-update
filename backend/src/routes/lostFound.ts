import { randomUUID } from 'node:crypto';
import path from 'node:path';
import express, { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { CampusBlock } from '../models/campus.js';
import { User } from '../models/index.js';
import { LF_CATEGORIES, LF_STATUSES, LostFoundItem } from '../models/lostFound.js';
import { Notification } from '../models/notification.js';
import { evidencePath, removeEvidence, storeEvidence, validateEvidence, type EvidenceInput } from '../services/evidence.js';
import { checkSafety } from '../services/intelligence.js';
import { universityConfig } from '../universityConfig.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const lostFoundRouter = Router();
lostFoundRouter.use(authenticate);

const objectId = z.string().regex(/^[a-f0-9]{24}$/);
const expiryDays = Math.max(7, Number(process.env.LOST_FOUND_EXPIRY_DAYS || 30));

async function autoExpireItems() {
  await LostFoundItem.updateMany(
    { status: { $in: ['OPEN', 'MATCHED'] }, expiresAt: { $lt: new Date() } },
    { $set: { status: 'CLOSED' } },
  );
}

async function notifyUser(userId: unknown, title: string, message: string, linkPath = '/lost-found') {
  try {
    await Notification.create({
      userId,
      key: `lf:${randomUUID()}`,
      type: 'LOST_FOUND',
      title,
      message,
      path: linkPath,
      createdAt: new Date(),
    });
  } catch { /* non-blocking */ }
}

async function findProbableMatches(item: any) {
  const oppositeKind = item.kind === 'LOST' ? 'FOUND' : 'LOST';
  const windowMs = 14 * 86400000;
  const candidates = await LostFoundItem.find({
    _id: { $ne: item._id },
    kind: oppositeKind,
    category: item.category,
    status: { $in: ['OPEN', 'MATCHED'] },
    itemDate: { $gte: new Date(+item.itemDate - windowMs), $lte: new Date(+item.itemDate + windowMs) },
  }).limit(100);

  if (!candidates.length) return [];

  let matchedIds: string[] = [];
  try {
    const response = await fetch(`${config.aiServiceUrl}/similarity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `${item.title} ${item.description} ${item.placeDetail}`,
        threshold: 0.25,
        candidates: candidates.map(c => ({ id: c._id.toString(), text: `${c.title} ${c.description} ${c.placeDetail}` })),
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const data = (await response.json()) as { matches: { id: string; similarity: number }[] };
      matchedIds = data.matches.slice(0, 5).map(m => m.id);
    }
  } catch {
    // Fallback: match same category & block if AI service is unavailable
    matchedIds = candidates
      .filter(c => !item.blockId || !c.blockId || item.blockId.equals(c.blockId))
      .slice(0, 5)
      .map(c => c._id.toString());
  }

  if (matchedIds.length) {
    await LostFoundItem.updateOne({ _id: item._id }, { $set: { status: 'MATCHED', matchedItemIds: matchedIds } });
    for (const matchId of matchedIds) {
      const match = candidates.find(c => c._id.toString() === matchId);
      if (match) {
        await LostFoundItem.updateOne({ _id: match._id, status: 'OPEN' }, { $set: { status: 'MATCHED' }, $addToSet: { matchedItemIds: item._id } });
        await notifyUser(match.postedBy, `Possible Lost & Found match: ${item.title}`, `A ${item.kind.toLowerCase()} item matching your post "${match.title}" was just listed.`);
      }
    }
    await notifyUser(item.postedBy, `Possible Lost & Found match found`, `We found ${matchedIds.length} potential match(es) for "${item.title}".`);
  }
  return matchedIds;
}

lostFoundRouter.get('/', asyncHandler(async (req, res) => {
  await autoExpireItems();
  const query = z.object({
    kind: z.enum(['LOST', 'FOUND']).optional(),
    category: z.enum(LF_CATEGORIES).optional(),
    blockId: objectId.optional(),
    status: z.enum(LF_STATUSES).optional(),
    search: z.string().trim().max(100).default(''),
  }).strict().parse(req.query);

  const filter: Record<string, unknown> = {};
  if (query.kind) filter.kind = query.kind;
  if (query.category) filter.category = query.category;
  if (query.blockId) filter.blockId = query.blockId;
  if (query.status) filter.status = query.status;
  if (query.search) {
    const literal = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['title', 'description', 'placeDetail', 'blockName'].map(f => ({ [f]: { $regex: literal, $options: 'i' } }));
  }

  const items = await LostFoundItem.find(filter)
    .populate('matchedItemIds', 'kind title blockName status itemDate')
    .sort({ createdAt: -1 })
    .limit(100);

  // Never publish personal contact details/phone numbers
  res.json({
    items: items.map(item => ({
      id: item._id.toString(),
      kind: item.kind,
      title: item.title,
      category: item.category,
      description: item.description,
      photoUrl: item.photo ? `/api/lost-found/${item._id.toString()}/photo` : null,
      blockId: item.blockId?.toString() || null,
      blockName: item.blockName,
      placeDetail: item.placeDetail,
      itemDate: item.itemDate,
      contactPreference: item.contactPreference,
      depositedAtSecurity: item.depositedAtSecurity,
      depositLocation: item.depositLocation,
      status: item.status,
      isOwner: item.postedBy.equals(req.currentUser!._id),
      matchedItems: item.matchedItemIds,
      claims: (item.postedBy.equals(req.currentUser!._id) || ['ADMIN', 'STAFF'].includes(req.currentUser!.role))
        ? item.claims
        : item.claims.filter(c => c.claimantId.equals(req.currentUser!._id)),
      createdAt: item.createdAt,
      expiresAt: item.expiresAt,
      isSample: item.isSample,
    })),
  });
}));

lostFoundRouter.post('/', express.raw({ type: 'multipart/form-data', limit: '8mb' }), asyncHandler(async (req, res) => {
  let rawFields: Record<string, unknown> = req.body || {};
  let photoInput: EvidenceInput | null = null;

  if (req.is('multipart/form-data')) {
    if (!Buffer.isBuffer(req.body)) throw new ApiError(400, 'Invalid form.');
    const form = await new Response(new Uint8Array(req.body), { headers: { 'Content-Type': req.headers['content-type']! } }).formData();
    rawFields = {
      kind: form.get('kind'),
      title: form.get('title'),
      category: form.get('category'),
      description: form.get('description'),
      blockId: form.get('blockId') || null,
      placeDetail: form.get('placeDetail') || '',
      itemDate: form.get('itemDate') || undefined,
      depositedAtSecurity: form.get('depositedAtSecurity') === 'true',
      depositLocation: form.get('depositLocation') || '',
    };
    const file = form.get('photo');
    if (file && typeof file !== 'string') photoInput = await validateEvidence(file, 'image');
  }

  const body = z.object({
    kind: z.enum(['LOST', 'FOUND']),
    title: z.string().trim().min(3).max(140),
    category: z.enum(LF_CATEGORIES),
    description: z.string().trim().min(5).max(2000),
    blockId: objectId.nullable().optional().default(null),
    placeDetail: z.string().trim().max(160).optional().default(''),
    itemDate: z.string().optional(),
    depositedAtSecurity: z.boolean().optional().default(false),
    depositLocation: z.string().trim().max(160).optional().default(''),
  }).strict().parse(rawFields);

  let blockName = 'Campus';
  if (body.blockId) {
    const block = await CampusBlock.findById(body.blockId);
    if (block) blockName = block.name;
  }

  const stored = photoInput ? await storeEvidence([photoInput]) : [];
  try {
    const item = await LostFoundItem.create({
      ...body,
      blockName,
      itemDate: body.itemDate ? new Date(body.itemDate) : new Date(),
      photo: stored[0] ? { storageKey: stored[0].storageKey, originalName: stored[0].originalName, mimeType: stored[0].mimeType, size: stored[0].size } : null,
      postedBy: req.currentUser!._id,
      expiresAt: new Date(Date.now() + expiryDays * 86400000),
    });
    const safety = await checkSafety(`${body.title} ${body.description}`);
    if (safety.isEmergency) {
      const admins = await User.find({ role: 'ADMIN', active: true }).select('_id');
      const now = new Date();
      for (const admin of admins) {
        await Notification.updateOne(
          { userId: admin._id, key: `lf-emergency:${item._id}:${admin._id}` },
          {
            $setOnInsert: {
              userId: admin._id,
              key: `lf-emergency:${item._id}:${admin._id}`,
              type: 'EMERGENCY_CRISIS',
              title: 'URGENT: Emergency signal in Lost & Found post',
              message: `Lost & Found post "${item.title}" triggered ${safety.emergencyType || 'CRITICAL'} safety check.`,
              path: '/lost-found',
              createdAt: now,
              readAt: null,
            },
          },
          { upsert: true },
        );
      }
    }
    const matchedIds = await findProbableMatches(item);
    const fresh = await LostFoundItem.findById(item._id);
    res.status(201).json({
      item: fresh,
      matchedCount: matchedIds.length,
      ...(safety.isEmergency ? {
        emergency: {
          isEmergency: true,
          emergencyType: safety.emergencyType,
          severity: 'CRITICAL',
          crisisHelplines: universityConfig.crisisHelplines,
        },
      } : {}),
    });
  } catch (error) {
    await removeEvidence(stored);
    throw error;
  }
}));

lostFoundRouter.get('/:id/photo', asyncHandler(async (req, res, next) => {
  const item = await LostFoundItem.findById(objectId.parse(req.params.id));
  if (!item?.photo?.storageKey) throw new ApiError(404, 'Photo not found.');
  res.sendFile(item.photo.storageKey, { root: path.dirname(evidencePath(item.photo.storageKey)), cacheControl: false, dotfiles: 'deny', headers: { 'Content-Type': item.photo.mimeType, 'X-Content-Type-Options': 'nosniff' } }, err => {
    if (err) next(new ApiError(404, 'Photo unavailable.'));
  });
}));

lostFoundRouter.post('/:id/claim', asyncHandler(async (req, res) => {
  const id = objectId.parse(req.params.id);
  const { proofDetails } = z.object({ proofDetails: z.string().trim().min(5).max(1000) }).strict().parse(req.body);
  const item = await LostFoundItem.findById(id);
  if (!item) throw new ApiError(404, 'Item not found.');
  if (['RETURNED', 'CLOSED'].includes(item.status)) throw new ApiError(409, 'This item is already closed or returned.');
  if (item.postedBy.equals(req.currentUser!._id)) throw new ApiError(400, 'You cannot claim your own post.');

  item.claims.push({ claimantId: req.currentUser!._id, claimantName: req.currentUser!.name, proofDetails, status: 'PENDING', createdAt: new Date() });
  item.status = 'CLAIMED';
  await item.save();

  await notifyUser(item.postedBy, `New claim on "${item.title}"`, `${req.currentUser!.name} submitted proof to claim this item.`);
  res.json({ item });
}));

lostFoundRouter.post('/:id/verify-claim', asyncHandler(async (req, res) => {
  const id = objectId.parse(req.params.id);
  const { claimId, decision } = z.object({ claimId: objectId, decision: z.enum(['APPROVE', 'REJECT']) }).strict().parse(req.body);
  const item = await LostFoundItem.findById(id);
  if (!item) throw new ApiError(404, 'Item not found.');
  const isAuthority = ['ADMIN', 'STAFF'].includes(req.currentUser!.role) || item.postedBy.equals(req.currentUser!._id);
  if (!isAuthority) throw new ApiError(403, 'Only the poster, Security Office, or Administration can verify claims.');

  const claim = item.claims.id(claimId);
  if (!claim) throw new ApiError(404, 'Claim not found.');
  claim.status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  claim.reviewedAt = new Date();
  if (decision === 'APPROVE') item.status = 'RETURNED';
  else if (!item.claims.some(c => c.status === 'PENDING')) item.status = item.matchedItemIds.length ? 'MATCHED' : 'OPEN';
  await item.save();

  await notifyUser(claim.claimantId, `Claim ${decision === 'APPROVE' ? 'approved' : 'declined'}: ${item.title}`, decision === 'APPROVE' ? 'Your claim was verified and the item has been marked returned.' : 'Your claim was declined by the poster/security office.');
  res.json({ item });
}));

lostFoundRouter.patch('/:id/moderate', authorize('ADMIN', 'STAFF'), asyncHandler(async (req, res) => {
  const id = objectId.parse(req.params.id);
  const body = z.object({
    status: z.enum(LF_STATUSES).optional(),
    depositedAtSecurity: z.boolean().optional(),
    depositLocation: z.string().trim().max(160).optional(),
  }).strict().parse(req.body);
  const item = await LostFoundItem.findByIdAndUpdate(id, { $set: body }, { new: true });
  if (!item) throw new ApiError(404, 'Item not found.');
  res.json({ item });
}));
