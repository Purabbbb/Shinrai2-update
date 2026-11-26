import type { PipelineStage } from 'mongoose';
import { Complaint } from '../models/complaint.js';
import { presentComplaints } from './related.js';

export function effectiveWorkflowStages(): PipelineStage[] {
  return [
    {
      $lookup: {
        from: 'complaints',
        localField: 'parentComplaintId',
        foreignField: '_id',
        as: '_root',
        pipeline: [{ $project: { status: 1, resolvedAt: 1, slaDeadline: 1, urgencyLevel: 1, departmentId: 1 } }],
      },
    },
    {
      $set: {
        _status: { $ifNull: [{ $arrayElemAt: ['$_root.status', 0] }, '$status'] },
        _resolvedAt: { $cond: [{ $gt: [{ $size: '$_root' }, 0] }, { $arrayElemAt: ['$_root.resolvedAt', 0] }, '$resolvedAt'] },
        _deadline: { $cond: [{ $gt: [{ $size: '$_root' }, 0] }, { $arrayElemAt: ['$_root.slaDeadline', 0] }, '$slaDeadline'] },
        _department: { $cond: [{ $gt: [{ $size: '$_root' }, 0] }, { $arrayElemAt: ['$_root.departmentId', 0] }, '$departmentId'] },
        _priority: { $ifNull: [{ $arrayElemAt: ['$_root.urgencyLevel', 0] }, '$urgencyLevel'] },
      },
    },
  ];
}

export const priorityExpression = (field = '$urgencyLevel') => ({
  $switch: {
    branches: [
      { case: { $eq: [field, 'HIGH'] }, then: 3 },
      { case: { $eq: [field, 'MEDIUM'] }, then: 2 },
      { case: { $eq: [field, 'LOW'] }, then: 1 },
    ],
    default: 0,
  },
});

export async function pagedComplaints(
  filter: Record<string, unknown>,
  page: number,
  limit: number,
  sort: Record<string, 1 | -1>,
  effectiveFilter: Record<string, unknown> = {},
  effective = false,
) {
  const now = new Date();
  const stages: PipelineStage[] = [
    { $match: filter },
    ...(effective ? effectiveWorkflowStages() : []),
    {
      $set: {
        _priorityRank: priorityExpression(effective ? '$_priority' : '$urgencyLevel'),
        _deadlineSort: { $ifNull: [effective ? '$_deadline' : '$slaDeadline', new Date('9999-12-31T00:00:00Z')] },
        _breached: {
          $cond: [
            {
              $and: [
                { $not: [{ $in: [effective ? '$_status' : '$status', ['SOLVED', 'CLOSED', 'REJECTED']] }] },
                { $ne: [{ $ifNull: [effective ? '$_deadline' : '$slaDeadline', null] }, null] },
                { $lt: [effective ? '$_deadline' : '$slaDeadline', now] },
              ],
            },
            1,
            0,
          ],
        },
      },
    },
    { $match: effectiveFilter },
    { $facet: { rows: [{ $sort: sort }, { $skip: (page - 1) * limit }, { $limit: limit }, { $project: { _id: 1 } }], count: [{ $count: 'total' }] } },
  ];
  const [result] = await Complaint.aggregate(stages);
  const ids = result.rows.map((row: { _id: unknown }) => row._id);
  const found = await Complaint.find({ _id: { $in: ids } });
  const ordered = ids.map((id: { toString(): string }) => found.find(item => item._id.toString() === id.toString())!).filter(Boolean);
  const total = result.count[0]?.total || 0;
  return { complaints: await presentComplaints(ordered), total, page, limit, pages: Math.ceil(total / limit) };
}
