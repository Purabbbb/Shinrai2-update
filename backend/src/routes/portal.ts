import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { Department, Officer, SlaRule, User, publicUser } from '../models/index.js';
import { asyncHandler } from '../utils/errors.js';
import { Complaint } from '../models/complaint.js';
import { presentComplaints } from '../services/related.js';
import { config } from '../config.js';
import { currentOfficer } from '../services/complaintAccess.js';
import { effectiveWorkflowStages } from '../services/complaintQueries.js';

export const portalRouter = Router();
portalRouter.use(authenticate);

portalRouter.get('/citizen/summary', authorize('CITIZEN', 'OFFICER'), asyncHandler(async (req, res) => {
  const citizenId = req.currentUser!._id;
  const [counts, recent] = await Promise.all([
    Complaint.aggregate([{ $match: { citizenId } }, ...effectiveWorkflowStages(), { $group: { _id: null, total: { $sum: 1 },
      resolved: { $sum: { $cond: [{ $eq: ['$_status', 'RESOLVED'] }, 1, 0] } }, pendingActions: { $sum: { $cond: ['$citizenActionRequired', 1, 0] } } } }]),
    Complaint.find({ citizenId }).sort({ createdAt: -1, _id: -1 }).limit(5),
  ]);
  const { total = 0, resolved = 0, pendingActions = 0 } = counts[0] || {};
  const open = total - resolved;
  res.json({ phase: config.phase, user: publicUser(req.currentUser!), stats: { total, open, resolved, pendingActions },
    recentComplaints: await presentComplaints(recent), capabilities: ['account', 'session', 'complaints', 'evidence', 'location', 'analysis', 'duplicates', 'work-tracking', 'verified-resolution'], nextPhase: 'Maps and notifications' });
}));

portalRouter.get('/officer/summary', authorize('OFFICER'), asyncHandler(async (req, res) => {
  const profile = await currentOfficer(req);
  const filter = { officerId: profile._id };
  const [officer, assigned, inProgress, completed, awaitingVerification, slaBreached] = await Promise.all([
    Officer.findById(profile._id).populate('departmentId', 'name code'),
    Complaint.countDocuments({ ...filter, status: { $in: ['ASSIGNED', 'OFFICER_ACCEPTED'] } }),
    Complaint.countDocuments({ ...filter, status: 'IN_PROGRESS' }), Complaint.countDocuments({ ...filter, status: 'RESOLVED' }),
    Complaint.countDocuments({ ...filter, status: { $in: ['RESOLUTION_SUBMITTED', 'VERIFICATION_PENDING'] } }),
    Complaint.countDocuments({ ...filter, status: { $ne: 'RESOLVED' }, slaDeadline: { $ne: null, $lt: new Date() } }),
  ]);
  res.json({ phase: config.phase, user: publicUser(req.currentUser!), officer, stats: { assigned, inProgress, completed, awaitingVerification, slaBreached }, nextPhase: 'Maps and notifications' });
}));

portalRouter.get('/admin/summary', authorize('ADMIN'), asyncHandler(async (_req, res) => {
  const [citizens, officers, admins, departments, slaRules, users] = await Promise.all([
    User.countDocuments({ role: 'CITIZEN' }), Officer.countDocuments({ active: true }),
    User.countDocuments({ role: 'ADMIN' }), Department.find().sort({ name: 1 }).lean(),
    SlaRule.find().sort({ hours: 1 }).lean(), User.find().sort({ createdAt: -1 }).limit(20),
  ]);
  res.json({ phase: config.phase, stats: { citizens, officers, admins, departments: departments.length },
    departments, slaRules, users: users.map(publicUser) });
}));

portalRouter.get('/departments', (_req, res, next) => {
  Department.find().sort({ name: 1 }).then(departments => res.json({ departments })).catch(next);
});
portalRouter.get('/officers', authorize('ADMIN'), asyncHandler(async (_req, res) => {
  const officers = await Officer.find().populate('userId', 'name email role').populate('departmentId', 'name code');
  res.json({ officers });
}));
