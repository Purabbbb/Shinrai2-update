import mongoose from 'mongoose';
import { Complaint, type ComplaintDocument } from '../models/complaint.js';
import { User } from '../models/index.js';
import { CommunityComment, CommunityFollow, CommunityReaction } from '../models/community.js';
import { presentComplaints } from './related.js';

export const publicAuthor = (user: any) => ({
  id: String(user?._id || ''),
  name: user?.name || 'Campus Member',
  role: user?.role || 'STUDENT',
});

export async function reactionData(ids: mongoose.Types.ObjectId[], type: 'REPORT' | 'COMMENT', viewer?: mongoose.Types.ObjectId) {
  const [counts, own] = await Promise.all([
    CommunityReaction.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { targetId: { $in: ids }, targetType: type, active: true } },
      { $group: { _id: '$targetId', count: { $sum: 1 } } },
    ]),
    viewer ? CommunityReaction.find({ targetId: { $in: ids }, targetType: type, userId: viewer, active: true }).select('targetId') : [],
  ]);
  return (id: mongoose.Types.ObjectId) => ({
    likes: counts.find(item => item._id.equals(id))?.count || 0,
    liked: own.some(item => item.targetId.equals(id)),
  });
}

/** Campus Feed hides reporter names by default and never exposes confidential issues. */
export async function publicReports(records: ComplaintDocument[], viewer?: mongoose.Types.ObjectId) {
  const visible = records.filter(item => !item.isConfidential);
  const ids = visible.map(item => item._id);
  const [effective, reactions, comments, follows] = await Promise.all([
    presentComplaints(visible),
    reactionData(ids, 'REPORT', viewer),
    CommunityComment.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { complaintId: { $in: ids } } },
      { $group: { _id: '$complaintId', count: { $sum: 1 } } },
    ]),
    viewer ? CommunityFollow.find({ complaintId: { $in: ids }, userId: viewer, active: true }).select('complaintId') : [],
  ]);

  return visible.map((item, i) => ({
    id: item._id.toString(),
    complaintId: item.complaintId,
    title: item.title,
    description: item.description,
    // Reporter name is hidden by default on the campus feed
    author: { id: '', name: item.reporterRole === 'FACULTY' ? 'University Faculty' : 'University Student', role: item.reporterRole || 'STUDENT' },
    category: item.category || item.reportedCategory || 'Other / General Query',
    group: item.issueGroup || 'General',
    status: effective[i]!.status,
    priority: effective[i]!.urgencyLevel,
    workVersion: item.workVersion,
    location: {
      blockName: item.location?.blockName || 'Campus-wide / Online',
      label: item.location?.label || 'Campus-wide / Online',
    },
    hashtags: item.hashtags || [],
    isDemo: !!item.demoKey,
    createdAt: item.createdAt,
    resolvedAt: effective[i]!.resolvedAt,
    assignment: effective[i]!.assignment ? { name: effective[i]!.assignment.officerName, assignedAt: effective[i]!.assignment.assignedAt } : null,
    media: item.media.map(media => ({ id: media._id.toString(), kind: media.kind, url: `/api/community/reports/${item.complaintId}/media/${media._id}`, mimeType: media.mimeType })),
    ...reactions(item._id),
    comments: comments.find(count => count._id.equals(item._id))?.count || 0,
    following: follows.some(follow => follow.complaintId.equals(item._id)),
    timeline: [
      { label: 'Submitted', at: item.createdAt },
      ...(effective[i]!.assignment?.assignedAt ? [{ label: 'Assigned', at: effective[i]!.assignment!.assignedAt }] : []),
      ...(effective[i]!.resolvedAt ? [{ label: 'Solved', at: effective[i]!.resolvedAt }] : []),
    ],
  }));
}

export async function publicComments(records: any[], viewer?: mongoose.Types.ObjectId) {
  const [parents, reactions] = await Promise.all([
    CommunityComment.find({ _id: { $in: records.flatMap(item => item.parentId ? [item.parentId] : []) } }),
    reactionData(records.map(item => item._id), 'COMMENT', viewer),
  ]);
  const [users, reports] = await Promise.all([
    User.find({ _id: { $in: [...records, ...parents].map(item => item.userId) } }).select('name role'),
    Complaint.find({ _id: { $in: records.map(item => item.complaintId) } }).select('complaintId title'),
  ]);
  return records.map(item => {
    const parent = parents.find(value => value._id.equals(item.parentId));
    const report = reports.find(value => value._id.equals(item.complaintId));
    return {
      id: item._id.toString(),
      body: item.body,
      createdAt: item.createdAt,
      depth: item.depth,
      parentId: item.parentId?.toString() || null,
      parent: parent ? { name: publicAuthor(users.find(user => user._id.equals(parent.userId))).name, body: parent.body.slice(0, 120) } : null,
      author: publicAuthor(users.find(user => user._id.equals(item.userId))),
      ...reactions(item._id),
      complaintId: report?.complaintId,
      reportTitle: report?.title,
    };
  });
}
