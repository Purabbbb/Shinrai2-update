import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { Department, Officer, SlaRule, User, publicUser } from '../models/index.js';
import { CampusBlock, IssueType } from '../models/campus.js';
import { asyncHandler } from '../utils/errors.js';
import { Complaint } from '../models/complaint.js';
import { presentComplaints } from '../services/related.js';
import { currentOfficer } from '../services/complaintAccess.js';
import { effectiveWorkflowStages } from '../services/complaintQueries.js';

export const portalRouter = Router();
portalRouter.use(authenticate);

async function reporterSummary(userId: unknown) {
  const [counts, recent] = await Promise.all([
    Complaint.aggregate([
      { $match: { studentId: userId } },
      ...effectiveWorkflowStages(),
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          resolved: { $sum: { $cond: [{ $in: ['$_status', ['SOLVED', 'CLOSED']] }, 1, 0] } },
          pendingActions: { $sum: { $cond: ['$citizenActionRequired', 1, 0] } },
        },
      },
    ]),
    Complaint.find({ studentId: userId }).sort({ createdAt: -1, _id: -1 }).limit(5),
  ]);
  const { total = 0, resolved = 0, pendingActions = 0 } = counts[0] || {};
  return { total, open: total - resolved, resolved, pendingActions, recent };
}

portalRouter.get('/student/summary', authorize('STUDENT'), asyncHandler(async (req, res) => {
  const summary = await reporterSummary(req.currentUser!._id);
  const mentor = req.currentUser!.mentorId ? await User.findById(req.currentUser!.mentorId).select('name email department') : null;
  res.json({
    user: publicUser(req.currentUser!),
    mentor: mentor ? { id: mentor._id.toString(), name: mentor.name, email: mentor.email, department: mentor.department } : null,
    stats: { total: summary.total, open: summary.open, resolved: summary.resolved, pendingActions: summary.pendingActions },
    recentComplaints: await presentComplaints(summary.recent),
  });
}));

portalRouter.get('/faculty/summary', authorize('FACULTY', 'MENTOR'), asyncHandler(async (req, res) => {
  const summary = await reporterSummary(req.currentUser!._id);
  res.json({
    user: publicUser(req.currentUser!),
    stats: { total: summary.total, open: summary.open, resolved: summary.resolved, pendingActions: summary.pendingActions },
    recentComplaints: await presentComplaints(summary.recent),
  });
}));

portalRouter.get('/mentor/summary', authorize('MENTOR'), asyncHandler(async (req, res) => {
  const mentorId = req.currentUser!._id;
  const [pending, forwarded, returned, escalated, menteesCount, recent] = await Promise.all([
    Complaint.countDocuments({ mentorId, status: 'PENDING_MENTOR', isConfidential: { $ne: true } }),
    Complaint.countDocuments({ mentorId, status: { $in: ['FORWARDED', 'ACCEPTED', 'IN_PROGRESS', 'SOLVED', 'CLOSED'] }, isConfidential: { $ne: true } }),
    Complaint.countDocuments({ mentorId, status: 'RETURNED_TO_REPORTER', isConfidential: { $ne: true } }),
    Complaint.countDocuments({ mentorId, status: { $in: ['ESCALATED', 'REOPENED'] }, isConfidential: { $ne: true } }),
    User.countDocuments({ mentorId, role: 'STUDENT', active: true }),
    Complaint.find({ mentorId, status: 'PENDING_MENTOR', isConfidential: { $ne: true } }).sort({ createdAt: -1 }).limit(5),
  ]);
  res.json({
    user: publicUser(req.currentUser!),
    stats: { pending, forwarded, returned, escalated, menteesCount },
    recentComplaints: await presentComplaints(recent),
  });
}));

portalRouter.get('/staff/summary', authorize('STAFF'), asyncHandler(async (req, res) => {
  const profile = await currentOfficer(req);
  const filter = { officerId: profile._id };
  const [officer, assigned, inProgress, solved, escalatedDept, slaBreached] = await Promise.all([
    Officer.findById(profile._id).populate('departmentId', 'name code'),
    Complaint.countDocuments({ ...filter, status: { $in: ['FORWARDED', 'ACCEPTED'] } }),
    Complaint.countDocuments({ ...filter, status: 'IN_PROGRESS' }),
    Complaint.countDocuments({ ...filter, status: { $in: ['SOLVED', 'CLOSED'] } }),
    profile.isDepartmentHead ? Complaint.countDocuments({ departmentId: profile.departmentId, status: { $in: ['ESCALATED', 'NOT_SOLVED', 'REOPENED'] } }) : 0,
    Complaint.countDocuments({ ...filter, status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] }, slaDeadline: { $ne: null, $lt: new Date() } }),
  ]);
  res.json({
    user: publicUser(req.currentUser!),
    officer,
    isDepartmentHead: !!profile.isDepartmentHead,
    stats: { assigned, inProgress, solved, escalatedDept, slaBreached },
  });
}));

portalRouter.get('/admin/summary', authorize('ADMIN'), asyncHandler(async (_req, res) => {
  const [students, faculty, mentors, staff, admins, departments, slaRules, users] = await Promise.all([
    User.countDocuments({ role: 'STUDENT' }),
    User.countDocuments({ role: 'FACULTY' }),
    User.countDocuments({ role: 'MENTOR' }),
    Officer.countDocuments({ active: true }),
    User.countDocuments({ role: 'ADMIN' }),
    Department.find({ active: true }).sort({ name: 1 }).lean(),
    SlaRule.find().sort({ hours: 1 }).lean(),
    User.find().sort({ createdAt: -1 }).limit(20),
  ]);
  res.json({
    stats: { students, faculty, mentors, staff, admins, departments: departments.length },
    departments,
    slaRules,
    users: users.map(publicUser),
  });
}));

portalRouter.get('/departments', asyncHandler(async (_req, res) => {
  const departments = await Department.find({ active: true }).sort({ name: 1 });
  res.json({ departments });
}));

portalRouter.get('/issue-types', asyncHandler(async (_req, res) => {
  const issueTypes = await IssueType.find({ active: true }).populate('defaultDepartmentId', 'name code').sort({ group: 1, name: 1 });
  res.json({ issueTypes });
}));

portalRouter.get('/blocks', asyncHandler(async (_req, res) => {
  const blocks = await CampusBlock.find({ active: true }).sort({ name: 1 });
  res.json({ blocks });
}));

portalRouter.get('/officers', authorize('ADMIN'), asyncHandler(async (_req, res) => {
  const officers = await Officer.find().populate('userId', 'name email role').populate('departmentId', 'name code');
  res.json({ officers });
}));
