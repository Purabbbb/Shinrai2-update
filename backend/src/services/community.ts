import mongoose from 'mongoose';
import { Complaint, type ComplaintDocument } from '../models/complaint.js';
import { User } from '../models/index.js';
import { CommunityComment, CommunityFollow, CommunityReaction } from '../models/community.js';
import { presentComplaints } from './related.js';
export const publicAuthor = (user: any) => ({ id: String(user?._id || ''), name: user?.name || 'Community member', role: user?.role || 'CITIZEN' });
export async function reactionData(ids: mongoose.Types.ObjectId[], type: 'REPORT' | 'COMMENT', viewer?: mongoose.Types.ObjectId) {
  const [counts, own] = await Promise.all([
    CommunityReaction.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([{ $match: { targetId: { $in: ids }, targetType: type, active: true } }, { $group: { _id: '$targetId', count: { $sum: 1 } } }]),
    viewer ? CommunityReaction.find({ targetId: { $in: ids }, targetType: type, userId: viewer, active: true }).select('targetId') : [],
  ]);
  return (id: mongoose.Types.ObjectId) => ({ likes: counts.find(item => item._id.equals(id))?.count || 0, liked: own.some(item => item.targetId.equals(id)) });
}
/** Explicit community projection: never spread operational evidence, emails or private audit notes. */
export async function publicReports(records: ComplaintDocument[], viewer?: mongoose.Types.ObjectId) {
  const ids = records.map(item => item._id);
  const [effective, users, reactions, comments, follows] = await Promise.all([
    presentComplaints(records), User.find({ _id: { $in: records.map(item => item.citizenId) } }).select('name role'), reactionData(ids, 'REPORT', viewer),
    CommunityComment.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([{ $match: { complaintId: { $in: ids } } }, { $group: { _id: '$complaintId', count: { $sum: 1 } } }]),
    viewer ? CommunityFollow.find({ complaintId: { $in: ids }, userId: viewer, active: true }).select('complaintId') : [],
  ]);
  return records.map((item, i) => ({ id: item._id.toString(), complaintId: item.complaintId, title: item.title, description: item.description,
    author: publicAuthor(users.find(user => user._id.equals(item.citizenId))), category: item.category || item.reportedCategory || 'Uncategorized',
    status: effective[i]!.status, priority: effective[i]!.urgencyLevel, workVersion: item.workVersion, location: { label: item.location!.label, latitude: item.location!.point!.coordinates[1], longitude: item.location!.point!.coordinates[0] },
    hashtags: item.hashtags || [], isDemo: !!item.demoKey, createdAt: item.createdAt, resolvedAt: effective[i]!.resolvedAt,
    assignment: effective[i]!.assignment ? { name: effective[i]!.assignment.officerName, assignedAt: effective[i]!.assignment.assignedAt } : null,
    media: item.media.map(media => ({ id: media._id.toString(), kind: media.kind, url: `/api/community/reports/${item.complaintId}/media/${media._id}`, mimeType: media.mimeType })),
    ...reactions(item._id), comments: comments.find(count => count._id.equals(item._id))?.count || 0,
    following: follows.some(follow => follow.complaintId.equals(item._id)),
    timeline: [{ label: 'Reported', at: item.createdAt }, ...(effective[i]!.assignment?.assignedAt ? [{ label: 'Officer assigned', at: effective[i]!.assignment!.assignedAt }] : []),
      ...(!item.parentComplaintId ? item.events.filter(event => ['OFFICER_ACCEPTED', 'IN_PROGRESS', 'RESOLUTION_SUBMITTED', 'RESOLUTION_REJECTED'].includes(event.type)).map(event => ({ label: ({ OFFICER_ACCEPTED: 'Assignment accepted', IN_PROGRESS: 'Work in progress', RESOLUTION_SUBMITTED: 'Awaiting verification', RESOLUTION_REJECTED: 'Returned for further work' } as Record<string, string>)[event.type], at: event.createdAt })) : []),
      ...(effective[i]!.resolvedAt ? [{ label: 'Resolved', at: effective[i]!.resolvedAt }] : [])],
  }));
}
export async function publicComments(records: any[], viewer?: mongoose.Types.ObjectId) {
  const [parents, reactions] = await Promise.all([CommunityComment.find({ _id: { $in: records.flatMap(item => item.parentId ? [item.parentId] : []) } }), reactionData(records.map(item => item._id), 'COMMENT', viewer)]);
  const [users, reports] = await Promise.all([User.find({ _id: { $in: [...records, ...parents].map(item => item.userId) } }).select('name role'), Complaint.find({ _id: { $in: records.map(item => item.complaintId) } }).select('complaintId title')]);
  return records.map(item => {
    const parent = parents.find(value => value._id.equals(item.parentId)); const report = reports.find(value => value._id.equals(item.complaintId));
    return { id: item._id.toString(), body: item.body, createdAt: item.createdAt, depth: item.depth, parentId: item.parentId?.toString() || null,
      parent: parent ? { name: publicAuthor(users.find(user => user._id.equals(parent.userId))).name, body: parent.body.slice(0, 120) } : null,
      author: publicAuthor(users.find(user => user._id.equals(item.userId))), ...reactions(item._id), complaintId: report?.complaintId, reportTitle: report?.title };
  });
}
