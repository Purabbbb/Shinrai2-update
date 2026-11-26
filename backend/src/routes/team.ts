import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { Department, Officer, User } from '../models/index.js';
import { Complaint } from '../models/complaint.js';
import { hashPassword } from '../services/password.js';
import { ApiError, asyncHandler } from '../utils/errors.js';
export const teamRouter = Router();
const access = [authorize('ADMIN')]; teamRouter.use(authenticate);
teamRouter.get('/admin/team', ...access, asyncHandler(async (_req, res) => {
  const profiles = await Officer.find().populate('userId', 'name email active').populate('departmentId', 'name');
  const workloads = await Complaint.aggregate([{ $match: { officerId: { $ne: null }, status: { $ne: 'RESOLVED' } } }, { $group: { _id: '$officerId', count: { $sum: 1 } } }]);
  res.json({ officers: profiles.map(item => ({ id: item._id.toString(), user: item.userId, department: item.departmentId, designation: item.designation, active: item.active, updatedAt: item.updatedAt, openTasks: workloads.find(row => row._id.equals(item._id))?.count || 0 })) });
}));
teamRouter.post('/officers', ...access, asyncHandler(async (req, res) => {
  const body = z.object({ accountMode: z.enum(['NEW', 'EXISTING']).default('NEW'), name: z.string().trim().min(2).max(80).optional(), email: z.string().trim().email().max(200).transform(value => value.toLowerCase()), password: z.string().min(12).max(128).optional(), departmentId: z.string().regex(/^[a-f0-9]{24}$/), designation: z.string().trim().min(2).max(80).default('Field Officer') }).strict().superRefine((value, context) => {
    if (value.accountMode === 'NEW' && (!value.name || !value.password)) context.addIssue({ code: 'custom', message: 'A name and initial password are required for a new officer.' });
    if (value.accountMode === 'EXISTING' && value.password !== undefined) context.addIssue({ code: 'custom', message: 'Existing citizens retain their own password. Do not submit a replacement password.' });
  }).parse(req.body);
  if (body.email.endsWith('@shinrai.demo')) throw new ApiError(400, 'The demo email domain is reserved.');
  if (!await Department.exists({ _id: body.departmentId })) throw new ApiError(400, 'Choose a configured department.');
  if (body.accountMode === 'EXISTING') {
    const citizen = await User.findOne({ email: body.email, role: 'CITIZEN', active: true, isDemo: false });
    if (!citizen) throw new ApiError(409, 'Choose an active registered citizen who does not already have staff access.');
    let profile;
    try {
      profile = await Officer.create({ userId: citizen._id, departmentId: body.departmentId, designation: body.designation });
      // Keep identity, password and report ownership. Existing sessions must sign in again.
      const changed = await User.updateOne({ _id: citizen._id, role: 'CITIZEN', active: true }, { $set: { role: 'OFFICER' }, $inc: { sessionVersion: 1 } });
      if (!changed.modifiedCount) throw new ApiError(409, 'The account changed while granting officer access. Refresh the directory.');
      res.status(201).json({ id: profile._id.toString(), citizenAccess: true }); return;
    } catch (error) {
      if (profile) {
        // A lost database acknowledgment must not delete a successfully granted profile.
        if (await User.exists({ _id: citizen._id, role: 'OFFICER' })) { res.status(201).json({ id: profile._id.toString(), citizenAccess: true }); return; }
        await Officer.deleteOne({ _id: profile._id });
      }
      if ((error as { code?: number }).code === 11000) throw new ApiError(409, 'Officer access already exists for this account. Refresh the directory.');
      throw error;
    }
  }
  if (await User.exists({ email: body.email })) throw new ApiError(409, 'This email already has an account. Choose Existing citizen to grant officer access without changing their password.');
  let user;
  try { user = await User.create({ name: body.name!, email: body.email, role: 'OFFICER', passwordHash: await hashPassword(body.password!) }); const profile = await Officer.create({ userId: user._id, departmentId: body.departmentId, designation: body.designation }); res.status(201).json({ id: profile._id.toString(), citizenAccess: true }); }
  catch (error) { if (user) await User.deleteOne({ _id: user._id, role: 'OFFICER' }); if ((error as { code?: number }).code === 11000) throw new ApiError(409, 'This email already has an account.'); throw error; }
}));
teamRouter.patch('/officers/:id', ...access, asyncHandler(async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id);
  const body = z.object({ departmentId: z.string().regex(/^[a-f0-9]{24}$/), active: z.boolean(), expectedUpdatedAt: z.string().datetime() }).strict().parse(req.body);
  const profile = await Officer.findById(id); if (!profile) throw new ApiError(404, 'Officer not found.');
  if (!await Department.exists({ _id: body.departmentId })) throw new ApiError(400, 'Choose a configured department.');
  if ((!body.active || !profile.departmentId.equals(body.departmentId)) && await Complaint.exists({ officerId: id, status: { $ne: 'RESOLVED' } })) throw new ApiError(409, 'This officer has open tasks. Complete or reassign them before changing their department or access.');
  const changed = await Officer.findOneAndUpdate({ _id: id, updatedAt: new Date(body.expectedUpdatedAt) }, { $set: { departmentId: body.departmentId, active: body.active } }, { new: true });
  if (!changed) throw new ApiError(409, 'The officer profile changed. Refresh before saving.'); res.json({ id: changed._id.toString(), active: changed.active, updatedAt: changed.updatedAt });
}));
