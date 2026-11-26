import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { config } from '../config.js';
import { Complaint, CATEGORIES, type ComplaintDocument } from '../models/complaint.js';
import { Department, SlaRule } from '../models/index.js';
import { complaintNotices, departmentComplaintNotices, notifyCommittedComplaint } from './notifications.js';

const settingsSchema = z.object({
  radiusMeters: z.coerce.number().min(10).max(2000),
  threshold: z.coerce.number().min(0.1).max(1),
  lookbackDays: z.coerce.number().int().min(1).max(365),
});
export const duplicateSettings = settingsSchema.parse({ radiusMeters: process.env.DUPLICATE_RADIUS_METERS || 250,
  threshold: process.env.DUPLICATE_SIMILARITY_THRESHOLD || 0.64, lookbackDays: process.env.DUPLICATE_LOOKBACK_DAYS || 90 });
const classificationSchema = z.object({ category: z.enum(CATEGORIES), confidence: z.number().min(0).max(1), source: z.enum(['text_rules', 'citizen_hint', 'unclassified']),
  matchedTerms: z.array(z.string().max(200)).max(30), method: z.literal('deterministic_text_rules'), version: z.string().max(100), warnings: z.array(z.string().max(500)).max(20) });
const duplicateSchema = z.object({ method: z.literal('weighted_token_cosine'), matches: z.array(z.object({ id: z.string().regex(/^[a-f0-9]{24}$/), similarity: z.number().min(0).max(1), distanceMeters: z.number().min(0) })).max(200) });
const urgencySchema = z.object({ score: z.number().min(0).max(1), level: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  factors: z.array(z.object({ name: z.string().max(100), contribution: z.number().min(0).max(1), reason: z.string().max(500) })).max(10),
  thresholds: z.object({ medium: z.number().min(0).max(1), high: z.number().min(0).max(1) }), version: z.string().max(100) });

async function inference<T>(endpoint: string, input: unknown, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(`${config.aiServiceUrl}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input), signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`AI service ${endpoint}: HTTP ${response.status}`);
  return schema.parse(await response.json());
}

export function distanceMeters(a: number[], b: number[]) {
  const radians = Math.PI / 180;
  const dLat = (b[1]! - a[1]!) * radians; const dLng = (b[0]! - a[0]!) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1]! * radians) * Math.cos(b[1]! * radians) * Math.sin(dLng / 2) ** 2;
  return 6371008.8 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

export async function queueAnalysis(complaint: ComplaintDocument, refresh = false) {
  if (complaint.parentComplaintId || !['SUBMITTED', 'AI_ANALYZED'].includes(complaint.status)) return complaint;
  if (complaint.analysisState === 'COMPLETE' && !refresh) return complaint;
  await Complaint.updateOne({ _id: complaint._id, parentComplaintId: null, status: { $in: ['SUBMITTED', 'AI_ANALYZED'] }, $or: [{ analysisState: { $in: ['FAILED', 'COMPLETE'] } }, { analysisState: { $exists: false } }] },
    { $set: { analysisState: 'PENDING', analysisStage: 'QUEUED', analysisError: null, analysisLeaseUntil: null } });
  return (await Complaint.findById(complaint._id))!;
}

/** One durable MongoDB lease per job; interrupted work can be reclaimed. */
export async function processNextAnalysis() {
  const token = randomUUID();
  const complaint = await Complaint.findOneAndUpdate({ parentComplaintId: null, status: { $in: ['SUBMITTED', 'AI_ANALYZED'] },
    $or: [{ analysisState: 'PENDING' }, { analysisState: 'RUNNING', analysisLeaseUntil: { $lt: new Date() } }] },
  { $set: { analysisState: 'RUNNING', analysisStage: 'CLASSIFYING', analysisToken: token, analysisLeaseUntil: new Date(Date.now() + 90000), analysisError: null }, $inc: { analysisAttempts: 1 } },
  { new: true, sort: { createdAt: 1 } });
  if (!complaint) return false;
  const owned = { _id: complaint._id, analysisToken: token, analysisState: 'RUNNING' };
  async function stage(name: string) {
    const result = await Complaint.updateOne(owned, { $set: { analysisStage: name, analysisLeaseUntil: new Date(Date.now() + 90000) } });
    if (!result.matchedCount) throw new Error('Analysis lease changed');
  }
  try {
    const classification = await inference('/classify', { title: complaint.title, description: complaint.description,
      hint: complaint.reportedCategory || (!complaint.aiAnalysis ? complaint.category : null) }, classificationSchema);
    await stage('DUPLICATES');
    const point = complaint.location!.point!.coordinates;
    const near = { $near: { $geometry: { type: 'Point', coordinates: point }, $maxDistance: duplicateSettings.radiusMeters } };
    const candidates = await Complaint.find({ _id: { $ne: complaint._id }, status: { $ne: 'RESOLVED' }, parentComplaintId: null,
      'location.point': near, createdAt: { $gte: new Date(Date.now() - duplicateSettings.lookbackDays * 86400000) },
      $or: [{ createdAt: { $lt: complaint.createdAt } }, { createdAt: complaint.createdAt, _id: { $lt: complaint._id } }],
    }).limit(201);
    const selected = candidates.slice(0, 200);
    const duplicates = await inference('/duplicates', { text: `${complaint.title} ${complaint.description}`, category: classification.category,
      threshold: duplicateSettings.threshold, radiusMeters: duplicateSettings.radiusMeters,
      candidates: selected.map(item => ({ id: item._id.toString(), text: `${item.title} ${item.description}`, category: item.category,
        distanceMeters: distanceMeters(point, item.location!.point!.coordinates) })) }, duplicateSchema);
    const matches = duplicates.matches.filter(match => selected.some(item => item._id.toString() === match.id) && match.similarity >= duplicateSettings.threshold && match.distanceMeters <= duplicateSettings.radiusMeters);
    await stage('URGENCY');
    const nearbyCount = await Complaint.countDocuments({ _id: { $ne: complaint._id }, status: { $ne: 'RESOLVED' },
      'location.point': { $geoWithin: { $centerSphere: [point, duplicateSettings.radiusMeters / 6371008.8] } } });
    const urgency = await inference('/urgency', { category: classification.category, text: `${complaint.title} ${complaint.description} ${complaint.location!.label}`,
      nearbyCount: Math.min(1000000, nearbyCount), similarCount: matches.length }, urgencySchema);
    await stage('ROUTING');
    const departments = await Department.find(complaint.departmentOverride ? { _id: complaint.departmentOverride.departmentId } : { categories: classification.category }).limit(2);
    const department = departments.length === 1 ? departments[0]! : null;
    const priority = complaint.priorityOverride?.level || urgency.level;
    const sla = department ? await SlaRule.findOne({ priority }) : null;
    const warnings = [...classification.warnings];
    if (!department) warnings.push('Department routing needs review: no unique category mapping is configured.');
    if (!sla) warnings.push('No SLA deadline was set because a routing or SLA rule is missing.');
    if (candidates.length > 200) warnings.push('Duplicate search inspected the nearest 200 eligible reports; more may exist.');
    const now = new Date();
    const eventType = complaint.aiAnalysis ? 'ANALYSIS_REFRESHED' : 'AI_ANALYZED';
    const snapshot = { ...complaint.toObject(), category: classification.category, status: 'AI_ANALYZED' as const,
      departmentId: department?._id || null, departmentName: department?.name || null };
    const notices = await complaintNotices(snapshot, [eventType], now);
    // Only a new/different route alerts department officers; a same-route retry is silent.
    if (department && !department._id.equals(complaint.departmentId)) notices.push(...await departmentComplaintNotices(snapshot, now));
    const committed = await Complaint.updateOne(owned, { $set: {
      reportedCategory: complaint.reportedCategory || (!complaint.aiAnalysis ? complaint.category : null), category: classification.category,
      aiAnalysis: { ...classification, warnings, urgency, duplicateMethod: duplicates.method,
        duplicateSettings, nearbyCount, similarCount: matches.length, candidates: matches.slice(0, 10).map(match => ({ ...match,
          complaintId: selected.find(item => item._id.toString() === match.id)!.complaintId })), analyzedAt: now.toISOString() },
      urgencyScore: urgency.score, urgencyLevel: priority, departmentId: department?._id || null, departmentName: department?.name || null,
      slaDeadline: sla ? new Date(complaint.createdAt.getTime() + sla.hours * 3600000) : null,
      citizenActionRequired: false,
      status: 'AI_ANALYZED', analysisState: 'COMPLETE', analysisStage: 'COMPLETE', analyzedAt: now,
      analysisToken: null, analysisLeaseUntil: null, analysisError: null,
    }, $push: { notificationOutbox: { $each: notices }, events: { $each: [
      { type: eventType, message: `Prototype analysis identified ${classification.category} with ${urgency.level.toLowerCase()} priority.`, actorId: complaint.citizenId, createdAt: now },
      ...(department ? [{ type: 'DEPARTMENT_ROUTED', message: `Routed to ${department.name}. Officer assignment is pending.`, actorId: complaint.citizenId, createdAt: now }] : []),
    ] } } });
    if (committed.modifiedCount) await notifyCommittedComplaint(complaint._id);
  } catch (error) {
    console.error('Complaint analysis failed:', error instanceof Error ? error.message : 'Unknown error');
    await Complaint.updateOne(owned, { $set: { analysisState: 'FAILED', analysisStage: 'FAILED', analysisToken: null, analysisLeaseUntil: null,
      analysisError: 'AI analysis is unavailable. Your complaint and evidence are saved. Please retry analysis.' } });
  }
  return true;
}

export function startAnalysisWorker() {
  let stopped = false; let timer: ReturnType<typeof setTimeout>;
  const tick = async () => {
    try { await processNextAnalysis(); } catch (error) { console.error('Analysis worker:', (error as Error).message); }
    if (!stopped) timer = setTimeout(() => { void tick(); }, 750);
  };
  void tick();
  return () => { stopped = true; clearTimeout(timer); };
}
