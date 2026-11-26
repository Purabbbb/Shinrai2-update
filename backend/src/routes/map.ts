import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { Complaint, CATEGORIES, STATUSES } from '../models/complaint.js';
import { Officer } from '../models/index.js';
import { asyncHandler } from '../utils/errors.js';

export const mapRouter = Router();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { const date = new Date(`${value}T00:00:00Z`); return Number.isFinite(+date) && date.toISOString().startsWith(value); }, 'Choose a valid date.');
mapRouter.get('/map/issues', authenticate, asyncHandler(async (req, res) => {
  const query = z.object({ category: z.enum([...CATEGORIES, 'Uncategorized']).optional(), priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    status: z.enum([...STATUSES, 'OPEN']).optional(), department: z.union([z.string().regex(/^[a-f0-9]{24}$/), z.literal('unassigned')]).optional(),
    from: day.optional(), to: day.optional(), demo: z.enum(['true', 'false']).optional(),
  }).strict().refine(value => !value.from || !value.to || value.from <= value.to, 'The end date must follow the start date.').parse(req.query);
  const filter: Record<string, unknown> = { parentComplaintId: null };
  if (query.category) filter.category = query.category === 'Uncategorized' ? null : query.category;
  if (query.priority) filter.urgencyLevel = query.priority;
  if (query.status) filter.status = query.status === 'OPEN' ? { $ne: 'RESOLVED' } : query.status;
  if (query.department) filter.departmentId = query.department === 'unassigned' ? null : query.department;
  if (query.demo) filter.demoKey = { $exists: query.demo === 'true' };
  if (query.from || query.to) filter.createdAt = { ...(query.from ? { $gte: new Date(`${query.from}T00:00:00+05:30`) } : {}), ...(query.to ? { $lt: new Date(+new Date(`${query.to}T00:00:00+05:30`) + 86400000) } : {}) };
  const user = req.currentUser!;
  const [complaints, total, profile] = await Promise.all([Complaint.find(filter).sort({ createdAt: -1, _id: -1 }).limit(500).select('complaintId category urgencyLevel status location citizenId officerId departmentId departmentName createdAt slaDeadline demoKey'),
    Complaint.countDocuments(filter), user.role === 'OFFICER' ? Officer.findOne({ userId: user._id, active: true }) : null]);
  const issues = complaints.map(item => {
    const canView = user.role === 'ADMIN' || item.citizenId.equals(user._id) || !!(profile && item.officerId?.equals(profile._id));
    const [longitude, latitude] = item.location!.point!.coordinates;
    return { id: item.complaintId, category: item.category, priority: item.urgencyLevel, status: item.status,
      latitude: canView ? latitude : Number(latitude!.toFixed(2)), longitude: canView ? longitude : Number(longitude!.toFixed(2)),
      label: canView ? item.location!.label : 'Approximate community area', precise: canView, departmentId: item.departmentId, departmentName: item.departmentName,
      createdAt: item.createdAt, isDemo: !!item.demoKey, breached: item.status !== 'RESOLVED' && !!item.slaDeadline && item.slaDeadline < new Date(),
      path: canView ? `/${user.role === 'OFFICER' && item.citizenId.equals(user._id) ? 'citizen' : user.role.toLowerCase()}/complaints/${item.complaintId}` : null };
  });
  const cells = new Map<string, { latitude: number; longitude: number; count: number; open: number; high: number }>();
  for (const item of issues) {
    const latitude = Number(item.latitude!.toFixed(2)), longitude = Number(item.longitude!.toFixed(2)), key = `${latitude}:${longitude}`;
    const cell = cells.get(key) || { latitude, longitude, count: 0, open: 0, high: 0 }; cell.count++; if (item.status !== 'RESOLVED') cell.open++; if (item.priority === 'HIGH' && item.status !== 'RESOLVED') cell.high++; cells.set(key, cell);
  }
  res.json({ issues, total, shown: issues.length, limit: 500, truncated: total > 500, generatedAt: new Date(),
    zones: [...cells.values()].sort((a, b) => b.count - a.count).slice(0, 12),
    privacy: user.role === 'ADMIN' ? 'Administrator view includes exact submitted locations.' : 'Other citizens’ locations are rounded to roughly 1 km. Names, descriptions and evidence remain private.',
    densityScope: 'Counts of independent issues in the displayed sample, grouped into 0.01-degree cells; not population density or measured risk.' });
}));
