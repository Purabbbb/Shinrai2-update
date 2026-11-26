import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { Complaint, STATUSES } from '../models/complaint.js';
import { CampusBlock } from '../models/campus.js';
import { asyncHandler } from '../utils/errors.js';

export const mapRouter = Router();

mapRouter.get('/map/issues', authenticate, asyncHandler(async (req, res) => {
  const query = z.object({
    category: z.string().trim().max(100).optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    status: z.enum([...STATUSES, 'OPEN']).optional(),
    blockId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  }).strict().parse(req.query);

  const filter: Record<string, unknown> = {
    parentComplaintId: null,
    ...(req.currentUser!.role !== 'ADMIN' ? { isConfidential: { $ne: true } } : {}),
  };
  if (query.category) filter.category = query.category;
  if (query.priority) filter.urgencyLevel = query.priority;
  if (query.status) filter.status = query.status === 'OPEN' ? { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] } : query.status;
  if (query.blockId) filter['location.blockId'] = query.blockId;

  const [blocks, complaints] = await Promise.all([
    CampusBlock.find({ active: true }).sort({ name: 1 }).lean(),
    Complaint.find(filter)
      .sort({ createdAt: -1 })
      .limit(300)
      .select('complaintId title category issueGroup urgencyLevel status location departmentName createdAt slaDeadline escalationLevel'),
  ]);

  const byBlock = new Map<string, { blockId: string | null; blockName: string; total: number; open: number; high: number; escalated: number }>();
  for (const block of blocks) {
    byBlock.set(block._id.toString(), { blockId: block._id.toString(), blockName: block.name, total: 0, open: 0, high: 0, escalated: 0 });
  }

  const now = new Date();
  const issues = complaints.map(item => {
    const key = item.location?.blockId?.toString() || 'campus';
    const existing = byBlock.get(key) || {
      blockId: item.location?.blockId?.toString() || null,
      blockName: item.location?.blockName || 'Campus-wide / Online',
      total: 0,
      open: 0,
      high: 0,
      escalated: 0,
    };
    const isClosed = ['SOLVED', 'CLOSED', 'REJECTED'].includes(item.status);
    existing.total++;
    if (!isClosed) existing.open++;
    if (!isClosed && item.urgencyLevel === 'HIGH') existing.high++;
    if (!isClosed && ((item.escalationLevel || 0) > 0 || item.status === 'ESCALATED')) existing.escalated++;
    byBlock.set(key, existing);

    return {
      id: item.complaintId,
      title: item.title,
      category: item.category,
      group: item.issueGroup,
      priority: item.urgencyLevel,
      status: item.status,
      blockName: item.location?.blockName || 'Campus-wide / Online',
      label: item.location?.label || 'Campus-wide / Online',
      departmentName: item.departmentName,
      createdAt: item.createdAt,
      breached: !isClosed && !!item.slaDeadline && item.slaDeadline < now,
    };
  });

  res.json({
    blocks: [...byBlock.values()].sort((a, b) => b.open - a.open || b.total - a.total),
    issues,
    total: issues.length,
    generatedAt: now,
  });
}));
