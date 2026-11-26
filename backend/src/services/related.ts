import mongoose from 'mongoose';
import { Complaint, publicComplaint, type ComplaintDocument } from '../models/complaint.js';
import { duplicateSettings, distanceMeters } from './intelligence.js';
import { ApiError } from '../utils/errors.js';
import { User } from '../models/index.js';

function safeSummary(root: ComplaintDocument, count: number, supporters: number) {
  return { id: root._id.toString(), complaintId: root.complaintId, category: root.category, status: root.status,
    departmentName: root.departmentName, urgencyLevel: root.urgencyLevel, createdAt: root.createdAt,
    reportCount: count, supportCount: supporters };
}

type SavedMatch = { id: string; complaintId: string; similarity: number; distanceMeters: number };

// Preview and association use the same current eligibility checks. Analysis scores
// are snapshots; a candidate's category, position or lifecycle may have changed.
function eligibleMatch(child: ComplaintDocument, parent: ComplaintDocument, match: SavedMatch, now: number) {
  const older = parent.createdAt < child.createdAt || (+parent.createdAt === +child.createdAt && parent._id.toString() < child._id.toString());
  const distance = distanceMeters(child.location!.point!.coordinates, parent.location!.point!.coordinates);
  return Number.isFinite(match.similarity) && match.similarity >= duplicateSettings.threshold && match.similarity <= 1
    && Number.isFinite(distance) && distance <= duplicateSettings.radiusMeters
    && older && !parent._id.equals(child._id) && !parent.parentComplaintId && parent.status !== 'RESOLVED'
    && (!parent.category || parent.category === child.category)
    && +parent.createdAt >= now - duplicateSettings.lookbackDays * 86400000;
}

/** Counts derive from authoritative links; no vulnerable read/increment/write counter. */
export async function presentComplaints(complaints: ComplaintDocument[]) {
  const rootIds = [...new Set(complaints.map(item => (item.parentComplaintId || item._id).toString()))].map(id => new mongoose.Types.ObjectId(id));
  const [roots, members, citizens] = await Promise.all([
    Complaint.find({ _id: { $in: rootIds } }),
    Complaint.find({ $or: [{ _id: { $in: rootIds } }, { parentComplaintId: { $in: rootIds } }] }).select('_id parentComplaintId citizenId'),
    User.find({ _id: { $in: complaints.map(item => item.citizenId) } }).select('name'),
  ]);
  return complaints.map(complaint => {
    const rootId = (complaint.parentComplaintId || complaint._id).toString();
    const root = roots.find(item => item._id.toString() === rootId);
    const group = members.filter(item => (item.parentComplaintId || item._id).toString() === rootId);
    const workflow = complaint.parentComplaintId && root ? root : complaint;
    return { ...publicComplaint(complaint), citizenName: citizens.find(user => user._id.equals(complaint.citizenId))?.name || null,
      reportStatus: complaint.status, status: workflow.status,
      assignment: workflow.officerId ? { officerId: workflow.officerId.toString(), officerName: workflow.officerName, assignedAt: workflow.assignedAt } : null,
      resolvedAt: workflow.resolvedAt, slaDeadline: workflow.slaDeadline, urgencyLevel: workflow.urgencyLevel,
      departmentId: workflow.departmentId?.toString() || null, departmentName: workflow.departmentName,
      duplicateCount: Math.max(0, group.length - 1),
      duplicateGroup: root && (complaint.parentComplaintId || group.length > 1) ? safeSummary(root, group.length, new Set(group.map(item => item.citizenId.toString())).size) : null };
  });
}

export async function relatedReports(complaint: ComplaintDocument) {
  if (complaint.analysisState !== 'COMPLETE' || complaint.status !== 'AI_ANALYZED' || complaint.parentComplaintId
    || await Complaint.exists({ parentComplaintId: complaint._id })) return [];
  const candidates = (complaint.aiAnalysis?.candidates || []) as SavedMatch[];
  const matches = new Map(candidates.map(item => [item.id, item]));
  const now = Date.now();
  const savedRoots = await Complaint.find({ _id: { $in: [...matches.keys()] } });
  const roots = savedRoots.filter(root => eligibleMatch(complaint, root, matches.get(root._id.toString())!, now));
  const presented = await presentComplaints(roots);
  return roots.map((root, index) => ({ ...safeSummary(root, (presented[index]?.duplicateCount || 0) + 1, presented[index]?.duplicateGroup?.supportCount || 1),
    similarity: matches.get(root._id.toString())!.similarity,
    distanceMeters: distanceMeters(complaint.location!.point!.coordinates, root.location!.point!.coordinates),
    canViewFull: root.citizenId.equals(complaint.citizenId) }))
    .sort((a, b) => b.similarity - a.similarity || a.distanceMeters - b.distanceMeters || a.id.localeCompare(b.id));
}

// The local prototype runs one API process. Serializing structural changes prevents
// simultaneous A->B / B->C operations; the actual link and history use one DB write.
let linkQueue = Promise.resolve();
export async function linkReport(complaintId: mongoose.Types.ObjectId, citizenId: mongoose.Types.ObjectId, parentReference: string) {
  const previous = linkQueue; let release!: () => void;
  linkQueue = new Promise<void>(resolve => { release = resolve; });
  await previous;
  try {
    const child = await Complaint.findOne({ _id: complaintId, citizenId });
    if (!child) throw new ApiError(404, 'Complaint not found.');
    const parent = await Complaint.findOne({ complaintId: parentReference });
    if (!parent) throw new ApiError(404, 'Related complaint not found.');
    if (child.parentComplaintId) {
      if (child.parentComplaintId.equals(parent._id)) return child;
      throw new ApiError(409, 'Your report is already associated with another complaint.');
    }
    if (child.analysisState !== 'COMPLETE' || child.status !== 'AI_ANALYZED') throw new ApiError(409, 'Complete analysis before associating your report.');
    const match = (child.aiAnalysis?.candidates || []).find((item: SavedMatch) => item.id === parent._id.toString()) as SavedMatch | undefined;
    if (!match) throw new ApiError(403, 'Choose a nearby match identified for your report.');
    if (!eligibleMatch(child, parent, match, Date.now())) throw new ApiError(409, 'The saved match no longer meets the current criteria. Refresh analysis or keep your report separate.');
    if (await Complaint.exists({ parentComplaintId: child._id })) throw new ApiError(409, 'This report group has changed. Refresh analysis or keep your report separate.');
    const updated = await Complaint.findOneAndUpdate({ _id: child._id, parentComplaintId: null, analysisState: 'COMPLETE', status: 'AI_ANALYZED' },
      { $set: { parentComplaintId: parent._id }, $push: { events: { type: 'REPORT_ASSOCIATED', message: `You associated this report with #${parent.complaintId}. Your internal case records remain separate.`, actorId: citizenId } } }, { new: true });
    if (!updated) throw new ApiError(409, 'Your report changed. Refresh the page and try again.');
    return updated;
  } finally { release(); }
}
