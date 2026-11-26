import { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { Department, Officer, User, publicUser } from '../models/index.js';
import { Complaint } from '../models/complaint.js';
import { hashPassword } from '../services/password.js';
import { universityConfig } from '../universityConfig.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const teamRouter = Router();
const access = [authorize('ADMIN')];
teamRouter.use(authenticate);

teamRouter.get('/admin/team', ...access, asyncHandler(async (_req, res) => {
  const [profiles, mentors] = await Promise.all([
    Officer.find().populate('userId', 'name email active role employeeId department').populate('departmentId', 'name code'),
    User.find({ role: 'MENTOR', active: true }).select('name email department employeeId designation'),
  ]);
  const workloads = await Complaint.aggregate([
    { $match: { officerId: { $ne: null }, status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] } } },
    { $group: { _id: '$officerId', count: { $sum: 1 } } },
  ]);
  res.json({
    officers: profiles.map(item => ({
      id: item._id.toString(),
      user: item.userId,
      department: item.departmentId,
      designation: item.designation,
      isDepartmentHead: !!item.isDepartmentHead,
      active: item.active,
      updatedAt: item.updatedAt,
      openTasks: workloads.find(row => row._id.equals(item._id))?.count || 0,
    })),
    mentors: mentors.map(m => ({ id: m._id.toString(), name: m.name, email: m.email, department: m.department, employeeId: m.employeeId, designation: m.designation })),
  });
}));

teamRouter.get('/admin/users', ...access, asyncHandler(async (req, res) => {
  const query = z.object({
    role: z.enum(['STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN']).optional(),
    search: z.string().trim().max(100).default(''),
    page: z.coerce.number().int().min(1).max(1000).default(1),
  }).strict().parse(req.query);
  const filter: Record<string, unknown> = {};
  if (query.role) filter.role = query.role;
  if (query.search) {
    const literal = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['name', 'email', 'enrollmentNumber', 'employeeId'].map(field => ({ [field]: { $regex: literal, $options: 'i' } }));
  }
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((query.page - 1) * 25).limit(25),
    User.countDocuments(filter),
  ]);
  res.json({ users: users.map(publicUser), total, page: query.page, pages: Math.ceil(total / 25) });
}));

/** Admin-only creation of MENTOR, STAFF (with optional isDepartmentHead), and ADMIN accounts. */
teamRouter.post('/admin/members', ...access, asyncHandler(async (req, res) => {
  const body = z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email().max(200).transform(v => v.toLowerCase()),
    password: z.string().min(8).max(128),
    role: z.enum(['MENTOR', 'STAFF', 'ADMIN', 'FACULTY']),
    departmentId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
    department: z.string().trim().max(100).optional(),
    employeeId: z.string().trim().max(40).optional(),
    designation: z.string().trim().min(2).max(80).optional(),
    isDepartmentHead: z.boolean().optional().default(false),
  }).strict().superRefine((val, ctx) => {
    if (val.role === 'STAFF' && !val.departmentId) {
      ctx.addIssue({ code: 'custom', message: 'A department is required for department staff.' });
    }
  }).parse(req.body);

  if (body.email.endsWith(`@${universityConfig.demoEmailDomain}`)) {
    throw new ApiError(400, 'The demo email domain is reserved.');
  }
  if (await User.exists({ email: body.email })) {
    throw new ApiError(409, 'This email already has an account.');
  }
  if (body.departmentId && !await Department.exists({ _id: body.departmentId })) {
    throw new ApiError(400, 'Choose a configured department.');
  }

  let user;
  try {
    user = await User.create({
      name: body.name,
      email: body.email,
      role: body.role,
      passwordHash: await hashPassword(body.password),
      emailVerified: true,
      emailVerifiedAt: new Date(),
      employeeId: body.employeeId || null,
      department: body.department || null,
      designation: body.designation || (body.role === 'MENTOR' ? 'Faculty Mentor' : body.role === 'STAFF' ? 'Department Staff' : body.role),
    });
    if (body.role === 'STAFF' && body.departmentId) {
      await Officer.create({
        userId: user._id,
        departmentId: body.departmentId,
        designation: body.designation || (body.isDepartmentHead ? 'Department Head' : 'Department Staff'),
        isDepartmentHead: body.isDepartmentHead,
      });
    }
    res.status(201).json({ user: publicUser(user) });
  } catch (error) {
    if (user) await User.deleteOne({ _id: user._id });
    if ((error as { code?: number }).code === 11000) throw new ApiError(409, 'This email already has an account.');
    throw error;
  }
}));

// Keep /officers endpoint for backwards-compatible staff provisioning
teamRouter.post('/officers', ...access, asyncHandler(async (req, res) => {
  const body = z.object({
    accountMode: z.enum(['NEW', 'EXISTING']).default('NEW'),
    name: z.string().trim().min(2).max(80).optional(),
    email: z.string().trim().email().max(200).transform(value => value.toLowerCase()),
    password: z.string().min(8).max(128).optional(),
    departmentId: z.string().regex(/^[a-f0-9]{24}$/),
    designation: z.string().trim().min(2).max(80).default('Department Staff'),
    isDepartmentHead: z.boolean().optional().default(false),
  }).strict().superRefine((value, context) => {
    if (value.accountMode === 'NEW' && (!value.name || !value.password)) {
      context.addIssue({ code: 'custom', message: 'A name and initial password are required for a new staff member.' });
    }
    if (value.accountMode === 'EXISTING' && value.password !== undefined) {
      context.addIssue({ code: 'custom', message: 'Existing users retain their own password.' });
    }
  }).parse(req.body);

  if (body.email.endsWith(`@${universityConfig.demoEmailDomain}`)) throw new ApiError(400, 'The demo email domain is reserved.');
  if (!await Department.exists({ _id: body.departmentId })) throw new ApiError(400, 'Choose a configured department.');

  if (body.accountMode === 'EXISTING') {
    const existing = await User.findOne({ email: body.email, role: { $in: ['FACULTY', 'MENTOR', 'STUDENT'] }, active: true, isDemo: false });
    if (!existing) throw new ApiError(409, 'Choose an active user who does not already have staff access.');
    let profile;
    try {
      profile = await Officer.create({ userId: existing._id, departmentId: body.departmentId, designation: body.designation, isDepartmentHead: body.isDepartmentHead });
      const changed = await User.updateOne({ _id: existing._id, active: true }, { $set: { role: 'STAFF' }, $inc: { sessionVersion: 1 } });
      if (!changed.modifiedCount) throw new ApiError(409, 'The account changed while granting staff access. Refresh the directory.');
      res.status(201).json({ id: profile._id.toString() });
      return;
    } catch (error) {
      if (profile) await Officer.deleteOne({ _id: profile._id });
      if ((error as { code?: number }).code === 11000) throw new ApiError(409, 'Staff access already exists for this account.');
      throw error;
    }
  }

  if (await User.exists({ email: body.email })) throw new ApiError(409, 'This email already has an account.');
  let user;
  try {
    user = await User.create({ name: body.name!, email: body.email, role: 'STAFF', emailVerified: true, emailVerifiedAt: new Date(), passwordHash: await hashPassword(body.password!) });
    const profile = await Officer.create({ userId: user._id, departmentId: body.departmentId, designation: body.designation, isDepartmentHead: body.isDepartmentHead });
    res.status(201).json({ id: profile._id.toString() });
  } catch (error) {
    if (user) await User.deleteOne({ _id: user._id, role: 'STAFF' });
    if ((error as { code?: number }).code === 11000) throw new ApiError(409, 'This email already has an account.');
    throw error;
  }
}));

teamRouter.patch('/officers/:id', ...access, asyncHandler(async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id);
  const body = z.object({
    departmentId: z.string().regex(/^[a-f0-9]{24}$/),
    active: z.boolean(),
    isDepartmentHead: z.boolean().optional(),
    expectedUpdatedAt: z.string().datetime(),
  }).strict().parse(req.body);
  const profile = await Officer.findById(id);
  if (!profile) throw new ApiError(404, 'Staff profile not found.');
  if (!await Department.exists({ _id: body.departmentId })) throw new ApiError(400, 'Choose a configured department.');
  if ((!body.active || !profile.departmentId.equals(body.departmentId)) && await Complaint.exists({ officerId: id, status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] } })) {
    throw new ApiError(409, 'This staff member has open tasks. Complete or reassign them before changing their department or access.');
  }
  const updateFields: Record<string, unknown> = { departmentId: body.departmentId, active: body.active };
  if (body.isDepartmentHead !== undefined) updateFields.isDepartmentHead = body.isDepartmentHead;
  const changed = await Officer.findOneAndUpdate({ _id: id, updatedAt: new Date(body.expectedUpdatedAt) }, { $set: updateFields }, { new: true });
  if (!changed) throw new ApiError(409, 'The staff profile changed. Refresh before saving.');
  res.json({ id: changed._id.toString(), active: changed.active, isDepartmentHead: !!changed.isDepartmentHead, updatedAt: changed.updatedAt });
}));

/** Assign or update a student's mentor. */
teamRouter.patch('/admin/users/:id/mentor', ...access, asyncHandler(async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id);
  const body = z.object({ mentorId: z.string().regex(/^[a-f0-9]{24}$/).nullable() }).strict().parse(req.body);
  const student = await User.findOne({ _id: id, role: 'STUDENT' });
  if (!student) throw new ApiError(404, 'Student not found.');
  if (body.mentorId) {
    const mentor = await User.findOne({ _id: body.mentorId, role: 'MENTOR', active: true });
    if (!mentor) throw new ApiError(400, 'Choose an active mentor.');
  }
  await User.updateOne({ _id: student._id }, { $set: { mentorId: body.mentorId } });
  res.json({ updated: true, studentId: student._id.toString(), mentorId: body.mentorId });
}));

/** Bulk-import student -> mentor mapping via CSV text (studentEmail,mentorEmail). */
teamRouter.post('/admin/mentors/import', ...access, asyncHandler(async (req, res) => {
  const body = z.object({ csv: z.string().min(3).max(200000) }).strict().parse(req.body);
  const lines = body.csv.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let updated = 0;
  const errors: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (i === 0 && line.toLowerCase().includes('student') && line.toLowerCase().includes('mentor')) continue;
    const parts = line.split(',').map(p => p.trim().toLowerCase());
    if (parts.length < 2 || !parts[0] || !parts[1]) {
      errors.push(`Line ${i + 1}: expected studentEmail,mentorEmail`);
      continue;
    }
    const [studentEmail, mentorEmail] = parts;
    const [student, mentor] = await Promise.all([
      User.findOne({ email: studentEmail, role: 'STUDENT' }),
      User.findOne({ email: mentorEmail, role: 'MENTOR', active: true }),
    ]);
    if (!student) { errors.push(`Line ${i + 1}: student not found (${studentEmail})`); continue; }
    if (!mentor) { errors.push(`Line ${i + 1}: active mentor not found (${mentorEmail})`); continue; }
    await User.updateOne({ _id: student._id }, { $set: { mentorId: mentor._id } });
    updated++;
  }
  res.json({ updated, errors });
}));
