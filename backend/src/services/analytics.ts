import { Complaint } from '../models/complaint.js';

const dayMs = 86400000;
export function indiaDay(date: Date) {
  return new Date(+date + 330 * 60000).toISOString().slice(0, 10);
}

export async function analyticsOverview(days = 30, now = new Date()) {
  const first = new Date(+new Date(`${indiaDay(now)}T00:00:00+05:30`) - (days - 1) * dayMs);
  const last = new Date(+first + days * dayMs);
  const closed = { $in: ['$status', ['SOLVED', 'CLOSED']] };
  const openCond = { $not: [{ $in: ['$status', ['SOLVED', 'CLOSED', 'REJECTED']] }] };
  const deadline = { $ne: [{ $ifNull: ['$slaDeadline', null] }, null] };
  const validClosure = { $and: [closed, { $ne: [{ $ifNull: ['$resolvedAt', null] }, null] }, { $gte: ['$resolvedAt', '$createdAt'] }] };
  const slaEligible = { $and: [validClosure, deadline] };
  const count = (condition: unknown) => ({ $sum: { $cond: [condition, 1, 0] } });
  const group = (field: string, missing: string) => [{ $group: { _id: { $ifNull: [field, missing] }, count: { $sum: 1 } } }, { $sort: { count: -1 as const, _id: 1 as const } }];

  const [data] = await Complaint.aggregate([
    { $match: { parentComplaintId: null } },
    {
      $facet: {
        totals: [{
          $group: {
            _id: null,
            total: { $sum: 1 },
            resolved: count(closed),
            highPriority: count({ $and: [openCond, { $eq: ['$urgencyLevel', 'HIGH'] }] }),
            pendingMentor: count({ $eq: ['$status', 'PENDING_MENTOR'] }),
            escalated: count({ $or: [{ $eq: ['$status', 'ESCALATED'] }, { $gt: ['$escalationLevel', 0] }] }),
            breached: count({ $and: [openCond, deadline, { $lt: ['$slaDeadline', now] }] }),
            dueSoon: count({ $and: [openCond, deadline, { $gte: ['$slaDeadline', now] }, { $lte: ['$slaDeadline', new Date(+now + dayMs)] }] }),
            missingDeadline: count({ $and: [openCond, { $not: [deadline] }] }),
            averageResolutionMs: { $avg: { $cond: [validClosure, { $subtract: ['$resolvedAt', '$createdAt'] }, null] } },
            resolutionSample: count(validClosure),
            slaEligible: count(slaEligible),
            slaMet: count({ $and: [slaEligible, { $lte: ['$resolvedAt', '$slaDeadline'] }] }),
          },
        }],
        categories: group('$category', 'Other / General Query'),
        groups: group('$issueGroup', 'General'),
        blocks: group('$location.blockName', 'Campus-wide / Online'),
        departments: group('$departmentName', 'Unassigned'),
        priorities: group('$urgencyLevel', 'Unrated'),
        statuses: group('$status', 'SUBMITTED'),
        submitted: [{ $match: { createdAt: { $gte: first, $lt: last } } }, { $group: { _id: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: 'Asia/Kolkata' } }, count: { $sum: 1 } } }],
        closed: [{ $match: { status: { $in: ['SOLVED', 'CLOSED'] }, resolvedAt: { $gte: first, $lt: last } } }, { $group: { _id: { $dateToString: { date: '$resolvedAt', format: '%Y-%m-%d', timezone: 'Asia/Kolkata' } }, count: { $sum: 1 } } }],
      },
    },
  ]);

  const value = data.totals[0] || {
    total: 0, resolved: 0, highPriority: 0, pendingMentor: 0, escalated: 0,
    breached: 0, dueSoon: 0, missingDeadline: 0, averageResolutionMs: null, resolutionSample: 0, slaEligible: 0, slaMet: 0,
  };
  const { _id, averageResolutionMs, ...totals } = value;
  const series = (rows: { _id: string; count: number }[]) => rows.map(row => ({ name: row._id, count: row.count }));

  return {
    generatedAt: now.toISOString(),
    scope: 'Independent campus issue records; linked duplicate reports are excluded.',
    timezone: 'Asia/Kolkata',
    days,
    stats: {
      ...totals,
      open: value.total - value.resolved,
      averageResolutionHours: averageResolutionMs === null ? null : Math.round(averageResolutionMs / 36000) / 100,
      slaCompliance: value.slaEligible ? Math.round(1000 * value.slaMet / value.slaEligible) / 10 : null,
    },
    categories: series(data.categories),
    groups: series(data.groups),
    blocks: series(data.blocks),
    departments: series(data.departments),
    priorities: series(data.priorities),
    statuses: series(data.statuses),
    trend: Array.from({ length: days }, (_, index) => {
      const date = indiaDay(new Date(+first + index * dayMs));
      return {
        date,
        submitted: data.submitted.find((row: { _id: string }) => row._id === date)?.count || 0,
        resolved: data.closed.find((row: { _id: string }) => row._id === date)?.count || 0,
      };
    }),
  };
}
