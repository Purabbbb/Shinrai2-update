import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { Complaint } from '../models/complaint.js';
import { config } from '../config.js';
import { seedShowcase } from '../services/demoData.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
export const demoRouter = Router();
demoRouter.get('/admin/demo', authenticate, authorize('ADMIN'), asyncHandler(async (_req, res) => {
  res.json({ enabled: config.demoMode, total: await Complaint.countDocuments({ demoKey: { $regex: '^phase9-showcase:' } }), target: 30 });
}));
demoRouter.post('/admin/demo', authenticate, authorize('ADMIN'), asyncHandler(async (req, res) => {
  if (!config.demoMode) throw new ApiError(403, 'Demo data is disabled.'); z.object({}).strict().parse(req.body || {});
  res.json(await seedShowcase());
}));
