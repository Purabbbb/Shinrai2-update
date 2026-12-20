import { createHash } from 'node:crypto';
import type mongoose from 'mongoose';
import { AiOverride } from '../models/aiOverride.js';
import { Complaint, type ComplaintDocument } from '../models/complaint.js';

export function hashTicketText(title: string, description: string): string {
  const norm = `${title || ''} ${description || ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
  return createHash('sha256').update(norm).digest('hex');
}

export async function recordAiOverride(params: {
  complaint: ComplaintDocument;
  finalCategory?: string | null;
  finalPriority?: string | null;
  actorId: mongoose.Types.ObjectId;
  actorRole: string;
}) {
  const { complaint, finalCategory, finalPriority, actorId, actorRole } = params;
  const ai = (complaint.aiAnalysis || {}) as {
    category?: string;
    method?: string;
    urgency?: { level?: string };
  };
  const aiCategory = ai.category || complaint.category || null;
  const aiUrgency = ai.urgency?.level || complaint.urgencyLevel || null;

  await AiOverride.create({
    complaintId: complaint.complaintId,
    aiCategory,
    finalCategory: finalCategory ?? complaint.category ?? null,
    aiUrgency,
    finalPriority: finalPriority ?? complaint.urgencyLevel ?? null,
    actorId,
    actorRole,
    // Never store raw text of confidential tickets — store only one-way SHA-256 hash.
    textHash: hashTicketText(complaint.title, complaint.description),
    method: ai.method || 'rules',
    createdAt: new Date(),
  });
}

export async function getAiFeedbackSummary() {
  const [analyzed, overrides] = await Promise.all([
    Complaint.find({ parentComplaintId: null, analysisState: 'COMPLETE' })
      .select('complaintId category urgencyLevel priorityOverride aiAnalysis')
      .lean(),
    AiOverride.find().sort({ createdAt: -1 }).limit(500).lean(),
  ]);

  const perCat = new Map<string, { total: number; agreed: number; overridden: number }>();
  const confusion = new Map<string, number>();

  for (const row of analyzed) {
    const ai = (row.aiAnalysis || {}) as { category?: string; urgency?: { level?: string } };
    const aiCat = ai.category || row.category || 'Uncategorized';
    const finalCat = row.category || aiCat;
    const entry = perCat.get(aiCat) || { total: 0, agreed: 0, overridden: 0 };
    entry.total += 1;

    const prioOverridden = Boolean(row.priorityOverride?.level && ai.urgency?.level && row.priorityOverride.level !== ai.urgency.level);
    const catOverridden = finalCat !== aiCat;
    if (catOverridden || prioOverridden) {
      entry.overridden += 1;
    } else {
      entry.agreed += 1;
    }
    perCat.set(aiCat, entry);
  }

  for (const ov of overrides) {
    if (ov.aiCategory && ov.finalCategory && ov.aiCategory !== ov.finalCategory) {
      const key = `${ov.aiCategory} -> ${ov.finalCategory}`;
      confusion.set(key, (confusion.get(key) || 0) + 1);
    }
    if (ov.aiUrgency && ov.finalPriority && ov.aiUrgency !== ov.finalPriority) {
      const key = `Priority ${ov.aiUrgency} -> ${ov.finalPriority}`;
      confusion.set(key, (confusion.get(key) || 0) + 1);
    }
  }

  const agreementPerCategory = [...perCat.entries()].map(([category, stats]) => ({
    category,
    total: stats.total,
    agreed: stats.agreed,
    overridden: stats.overridden,
    agreementRate: stats.total ? Math.round((stats.agreed / stats.total) * 100) : 100,
  })).sort((a, b) => a.agreementRate - b.agreementRate || b.total - a.total);

  const mostOverriddenCategories = agreementPerCategory
    .filter(item => item.overridden > 0)
    .sort((a, b) => b.overridden - a.overridden)
    .slice(0, 5);

  const confusionPairs = [...confusion.entries()]
    .map(([pair, count]) => ({ pair, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const totalAnalyzed = analyzed.length;
  const totalAgreed = agreementPerCategory.reduce((acc, row) => acc + row.agreed, 0);

  return {
    totalAnalyzed,
    totalOverrides: overrides.length,
    overallAgreementRate: totalAnalyzed ? Math.round((totalAgreed / totalAnalyzed) * 100) : 100,
    agreementPerCategory,
    mostOverriddenCategories,
    confusionPairs,
  };
}

export async function getHotspots(windowDays = 7, baselineDays = 30) {
  const now = Date.now();
  const windowStart = new Date(now - windowDays * 86400000);
  const baselineStart = new Date(now - baselineDays * 86400000);

  const rows = await Complaint.find({
    parentComplaintId: null,
    createdAt: { $gte: baselineStart },
  }).select('location.blockName category createdAt').lean();

  const buckets = new Map<string, { blockName: string; category: string; recentCount: number; priorCount: number }>();
  for (const r of rows) {
    const blockName = r.location?.blockName || 'Campus-wide';
    const category = r.category || 'Other / General Query';
    const key = `${blockName}||${category}`;
    const bucket = buckets.get(key) || { blockName, category, recentCount: 0, priorCount: 0 };
    if (new Date(r.createdAt) >= windowStart) {
      bucket.recentCount += 1;
    } else {
      bucket.priorCount += 1;
    }
    buckets.set(key, bucket);
  }

  const priorWindowRatio = Math.max(1, (baselineDays - windowDays) / windowDays);
  const hotspots = [...buckets.values()]
    .map(b => {
      const baselinePerWindow = b.priorCount / priorWindowRatio;
      const multiplier = baselinePerWindow > 0 ? Number((b.recentCount / baselinePerWindow).toFixed(2)) : (b.recentCount >= 3 ? 3.0 : 1.0);
      const isSpike = (b.recentCount >= 2 && multiplier >= 3) || b.recentCount >= 5;
      return {
        blockName: b.blockName,
        category: b.category,
        recentCount: b.recentCount,
        baselineAverage: Number(baselinePerWindow.toFixed(2)),
        multiplier,
        isSpike,
      };
    })
    .filter(h => h.recentCount > 0)
    .sort((a, b) => Number(b.isSpike) - Number(a.isSpike) || b.multiplier - a.multiplier || b.recentCount - a.recentCount)
    .slice(0, 15);

  return {
    windowDays,
    baselineDays,
    spikes: hotspots.filter(h => h.isSpike),
    topActivity: hotspots,
  };
}
