import mongoose from 'mongoose';
import { Complaint, publicComplaint, type ComplaintDocument } from '../models/complaint.js';
import { duplicateSettings } from './intelligence.js';
import { ApiError } from '../utils/errors.js';
import { User } from '../models/index.js';

function safeSummary(root: ComplaintDocument, count: number, supporters: number) {
  return {
    id: root._id.toString(),
    complaintId: root.complaintId,
    category: root.category,
    status: root.status,
    departmentName: root.departmentName,
    urgencyLevel: root.urgencyLevel,
    createdAt: root.createdAt,
    reportCount: count,
    supportCount: supporters,
  };
}

type SavedMatch = { id: string; complaintId: string; similarity: number; sameBlock?: boolean };

function eligibleMatch(child: ComplaintDocument, parent: ComplaintDocument, match: SavedMatch, now: number) {
  const older = parent.createdAt < child.createdAt || (+parent.createdAt === +child.createdAt && parent._id.toString() < child._id.toString());
  const sameBlock = !child.location?.blockId || !parent.location?.blockId || child.location.blockId.equals(parent.location.blockId);
  return (
    Number.isFinite(match.similarity)
    && match.similarity >= duplicateSettings.threshold
    && match.similarity <= 1
    && sameBlock
    && older
    && !parent._id.equals(child._id)
    && !parent.parentComplaintId
    && !['SOLVED', 'CLOSED', 'REJECTED'].includes(parent.status)
    && (!parent.category || parent.category === child.category)
    && !parent.isConfidential
    && +parent.createdAt >= now - duplicateSettings.lookbackDays * 86400000
  );
}

export async function presentComplaints(complaints: ComplaintDocument[]) {
  const rootIds = [...new Set(complaints.map(item => (item.parentComplaintId || item._id).toString()))].map(id => new mongoose.Types.ObjectId(id));
  const [roots, members, reporters] = await Promise.all([
    Complaint.find({ _id: { $in: rootIds } }),
    Complaint.find({ $or: [{ _id: { $in: rootIds } }, { parentComplaintId: { $in: rootIds } }] }).select('_id parentComplaintId studentId'),
    User.find({ _id: { $in: complaints.map(item => item.studentId) } }).select('name email role'),
  ]);
  return complaints.map(complaint => {
    const rootId = (complaint.parentComplaintId || complaint._id).toString();
    const root = roots.find(item => item._id.toString() === rootId);
    const group = members.filter(item => (item.parentComplaintId || item._id).toString() === rootId);
    const workflow = complaint.parentComplaintId && root ? root : complaint;
    const reporter = reporters.find(user => user._id.equals(complaint.studentId));
    return {
      ...publicComplaint(complaint),
      studentName: reporter?.name || null,
      citizenName: reporter?.name || null,
      reportStatus: complaint.status,
      status: workflow.status,
      assignment: workflow.officerId ? { officerId: workflow.officerId.toString(), officerName: workflow.officerName, assignedAt: workflow.assignedAt } : null,
      resolvedAt: workflow.resolvedAt,
      slaDeadline: workflow.slaDeadline,
      urgencyLevel: workflow.urgencyLevel,
      departmentId: workflow.departmentId?.toString() || null,
      departmentName: workflow.departmentName,
      duplicateCount: Math.max(0, group.length - 1),
      duplicateGroup: root && (complaint.parentComplaintId || group.length > 1)
        ? safeSummary(root, group.length, new Set(group.map(item => item.studentId.toString())).size)
        : null,
    };
  });
}

export async function relatedReports(complaint: ComplaintDocument) {
  if (complaint.isConfidential || complaint.parentComplaintId || await Complaint.exists({ parentComplaintId: complaint._id })) return [];
  const candidates = (complaint.aiAnalysis?.candidates || []) as SavedMatch[];
  const matches = new Map(candidates.map(item => [item.id, item]));
  const now = Date.now();
  const savedRoots = await Complaint.find({ _id: { $in: [...matches.keys()] } });
  const roots = savedRoots.filter(root => eligibleMatch(complaint, root, matches.get(root._id.toString())!, now));
  const presented = await presentComplaints(roots);
  return roots
    .map((root, index) => ({
      ...safeSummary(root, (presented[index]?.duplicateCount || 0) + 1, presented[index]?.duplicateGroup?.supportCount || 1),
      similarity: matches.get(root._id.toString())!.similarity,
      blockName: root.location?.blockName || 'Campus',
      canViewFull: root.studentId.equals(complaint.studentId),
    }))
    .sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id));
}

let linkQueue = Promise.resolve();
export async function linkReport(complaintId: mongoose.Types.ObjectId, studentId: mongoose.Types.ObjectId, parentReference: string) {
  const previous = linkQueue;
  let release!: () => void;
  linkQueue = new Promise<void>(resolve => { release = resolve; });
  await previous;
  try {
    const child = await Complaint.findOne({ _id: complaintId, studentId });
    if (!child) throw new ApiError(404, 'Issue not found.');
    const parent = await Complaint.findOne({ complaintId: parentReference });
    if (!parent) throw new ApiError(404, 'Related issue not found.');
    if (child.parentComplaintId) {
      if (child.parentComplaintId.equals(parent._id)) return child;
      throw new ApiError(409, 'Your issue is already linked with another ticket.');
    }
    const match = (child.aiAnalysis?.candidates || []).find((item: SavedMatch) => item.id === parent._id.toString()) as SavedMatch | undefined;
    if (!match) throw new ApiError(403, 'Choose a matching campus issue identified for your report.');
    if (!eligibleMatch(child, parent, match, Date.now())) throw new ApiError(409, 'The saved match no longer meets the current criteria.');
    if (await Complaint.exists({ parentComplaintId: child._id })) throw new ApiError(409, 'This issue group has changed.');
    const updated = await Complaint.findOneAndUpdate(
      { _id: child._id, parentComplaintId: null },
      {
        $set: { parentComplaintId: parent._id },
        $push: { events: { type: 'REPORT_ASSOCIATED', message: `Linked this issue with #${parent.complaintId}.`, actorId: studentId, actorRole: 'STUDENT' } },
      },
      { new: true },
    );
    if (!updated) throw new ApiError(409, 'Your issue changed. Refresh and try again.');
    return updated;
  } finally {
    release();
  }
}
