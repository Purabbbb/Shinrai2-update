import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { config } from '../config.js';
import { Complaint, type ComplaintDocument } from '../models/complaint.js';
import { IssueType } from '../models/campus.js';
import { Department, SlaRule } from '../models/index.js';

const settingsSchema = z.object({
  threshold: z.coerce.number().min(0.1).max(1),
  lookbackDays: z.coerce.number().int().min(1).max(365),
});
export const duplicateSettings = settingsSchema.parse({
  threshold: process.env.DUPLICATE_SIMILARITY_THRESHOLD || 0.6,
  lookbackDays: process.env.DUPLICATE_LOOKBACK_DAYS || 60,
});

const safetySchema = z.object({
  isEmergency: z.boolean(),
  emergencyType: z.string().nullable(),
  matchedSignals: z.array(z.string().max(200)).max(30),
  severity: z.enum(['CRITICAL']).nullable(),
});

export type SafetyCheckResult = z.infer<typeof safetySchema>;

const classificationSchema = z.object({
  category: z.string().min(1).max(100),
  secondaryCategories: z.array(z.string().max(100)).max(10).optional().default([]),
  confidence: z.number().min(0).max(1),
  source: z.enum(['text_rules', 'reporter_hint', 'citizen_hint', 'unclassified', 'llm']),
  matchedTerms: z.array(z.string().max(200)).max(30),
  method: z.string().min(1).max(60),
  model: z.string().max(120).nullable().optional(),
  detectedLanguage: z.string().max(40).optional(),
  suspectedEmergency: z.boolean().optional(),
  isEmergency: z.boolean().optional(),
  emergencyType: z.string().nullable().optional(),
  matchedSignals: z.array(z.string().max(200)).max(30).optional(),
  severity: z.enum(['CRITICAL']).nullable().optional(),
  llmAssessment: z.record(z.string(), z.unknown()).nullable().optional(),
  version: z.string().max(100),
  warnings: z.array(z.string().max(500)).max(20),
});

const duplicateSchema = z.object({
  method: z.literal('weighted_token_cosine'),
  matches: z.array(z.object({ id: z.string().regex(/^[a-f0-9]{24}$/), similarity: z.number().min(0).max(1) })).max(200),
});

const urgencySchema = z.object({
  score: z.number().min(0).max(1),
  level: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  factors: z.array(z.object({ name: z.string().max(100), contribution: z.number().min(0).max(1), reason: z.string().max(500) })).max(15),
  thresholds: z.object({ medium: z.number().min(0).max(1), high: z.number().min(0).max(1) }),
  method: z.string().min(1).max(60).optional(),
  model: z.string().max(120).nullable().optional(),
  version: z.string().max(100),
});

export async function checkSafety(text: string): Promise<SafetyCheckResult> {
  try {
    return await inference('/safety/check', { text: text.slice(0, 5400) }, safetySchema);
  } catch {
    return { isEmergency: false, emergencyType: null, matchedSignals: [], severity: null };
  }
}

async function inference<T>(endpoint: string, input: unknown, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(`${config.aiServiceUrl}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`AI service ${endpoint}: HTTP ${response.status}`);
  return schema.parse(await response.json());
}

export async function queueAnalysis(complaint: ComplaintDocument, refresh = false) {
  if (complaint.parentComplaintId) return complaint;
  if (complaint.analysisState === 'COMPLETE' && !refresh) return complaint;
  await Complaint.updateOne(
    { _id: complaint._id, parentComplaintId: null },
    { $set: { analysisState: 'PENDING', analysisStage: 'QUEUED', analysisError: null, analysisLeaseUntil: null } },
  );
  return (await Complaint.findById(complaint._id))!;
}

/** Background analysis enriches suggestions & duplicate matches without overriding mentor/admin routing. */
export async function processNextAnalysis() {
  const token = randomUUID();
  const complaint = await Complaint.findOneAndUpdate(
    {
      parentComplaintId: null,
      $or: [{ analysisState: 'PENDING' }, { analysisState: 'RUNNING', analysisLeaseUntil: { $lt: new Date() } }],
    },
    {
      $set: {
        analysisState: 'RUNNING',
        analysisStage: 'CLASSIFYING',
        analysisToken: token,
        analysisLeaseUntil: new Date(Date.now() + 90000),
        analysisError: null,
      },
      $inc: { analysisAttempts: 1 },
    },
    { new: true, sort: { createdAt: 1 } },
  );
  if (!complaint) return false;
  const owned = { _id: complaint._id, analysisToken: token, analysisState: 'RUNNING' };

  async function stage(name: string) {
    const result = await Complaint.updateOne(owned, { $set: { analysisStage: name, analysisLeaseUntil: new Date(Date.now() + 90000) } });
    if (!result.matchedCount) throw new Error('Analysis lease changed');
  }

  try {
    const classification = await inference('/classify', {
      title: complaint.title,
      description: complaint.description,
      hint: complaint.reportedCategory || complaint.category || null,
      isConfidential: !!complaint.isConfidential,
    }, classificationSchema);

    await stage('DUPLICATES');
    const blockFilter = complaint.location?.blockId ? { 'location.blockId': complaint.location.blockId } : {};
    const candidates = await Complaint.find({
      _id: { $ne: complaint._id },
      status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] },
      parentComplaintId: null,
      isConfidential: { $ne: true },
      ...blockFilter,
      createdAt: { $gte: new Date(Date.now() - duplicateSettings.lookbackDays * 86400000) },
      $or: [{ createdAt: { $lt: complaint.createdAt } }, { createdAt: complaint.createdAt, _id: { $lt: complaint._id } }],
    }).limit(200);

    const duplicates = await inference('/duplicates', {
      text: `${complaint.title} ${complaint.description}`,
      category: classification.category,
      threshold: duplicateSettings.threshold,
      candidates: candidates.map(item => ({
        id: item._id.toString(),
        text: `${item.title} ${item.description}`,
        category: item.category,
      })),
    }, duplicateSchema);

    const matches = duplicates.matches.filter(match => candidates.some(item => item._id.toString() === match.id) && match.similarity >= duplicateSettings.threshold);

    await stage('URGENCY');
    const nearbyCount = await Complaint.countDocuments({
      _id: { $ne: complaint._id },
      status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] },
      ...blockFilter,
    });

    const blockNameLower = String(complaint.location?.blockName || '').toLowerCase();
    const locationType = /hostel|mess/.test(blockNameLower) ? 'hostel' : 'academic';
    const urgency = await inference('/urgency', {
      category: classification.category,
      text: `${complaint.title} ${complaint.description} ${complaint.location?.label || ''}`,
      nearbyCount: Math.min(1000000, nearbyCount),
      similarCount: matches.length,
      isConfidential: !!complaint.isConfidential,
      llmAssessment: classification.llmAssessment ?? null,
      createdAt: complaint.createdAt ? new Date(complaint.createdAt).toISOString() : undefined,
      locationType,
    }, urgencySchema);

    await stage('ROUTING');
    const suggestedType = await IssueType.findOne({ name: classification.category, active: true });
    const suggestedDept = suggestedType ? await Department.findById(suggestedType.defaultDepartmentId) : null;
    const priority = complaint.priorityOverride?.level || complaint.urgencyLevel || urgency.level;
    const sla = !complaint.slaDeadline ? await SlaRule.findOne({ priority }) : null;

    const now = new Date();
    const updateFields: Record<string, unknown> = {
      aiAnalysis: {
        ...classification,
        suggestedDepartmentName: suggestedDept?.name || null,
        urgency,
        duplicateMethod: duplicates.method,
        duplicateSettings,
        nearbyCount,
        similarCount: matches.length,
        candidates: matches.slice(0, 10).map(match => ({
          ...match,
          complaintId: candidates.find(item => item._id.toString() === match.id)!.complaintId,
        })),
        analyzedAt: now.toISOString(),
      },
      urgencyScore: urgency.score,
      ...(complaint.urgencyLevel ? {} : { urgencyLevel: priority }),
      ...(!complaint.slaDeadline && sla ? { slaDeadline: new Date(complaint.createdAt.getTime() + sla.hours * 3600000) } : {}),
      analysisState: 'COMPLETE',
      analysisStage: 'COMPLETE',
      analyzedAt: now,
      analysisToken: null,
      analysisLeaseUntil: null,
      analysisError: null,
    };

    await Complaint.updateOne(owned, { $set: updateFields });
  } catch (error) {
    console.error('Issue analysis failed:', error instanceof Error ? error.message : 'Unknown error');
    await Complaint.updateOne(owned, {
      $set: {
        analysisState: 'FAILED',
        analysisStage: 'FAILED',
        analysisToken: null,
        analysisLeaseUntil: null,
        analysisError: 'AI suggestion service is currently unavailable. Your issue is saved and routed normally.',
      },
    });
  }
  return true;
}

export function startAnalysisWorker() {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const tick = async () => {
    try { await processNextAnalysis(); } catch (error) { console.error('Analysis worker:', (error as Error).message); }
    if (!stopped) timer = setTimeout(() => { void tick(); }, 1000);
  };
  void tick();
  return () => { stopped = true; clearTimeout(timer); };
}
