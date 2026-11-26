import { createHash } from 'node:crypto';
import type mongoose from 'mongoose';
import { Complaint, type ComplaintDocument } from '../models/complaint.js';
import { Department, Officer, User } from '../models/index.js';
import { ApiError } from '../utils/errors.js';
import { complaintNotices, departmentComplaintNotices, notifyCommittedComplaint } from './notifications.js';

export type WorkCommand = { requestId: string; expectedVersion: number };

export function commandHash(actor: string, body: unknown) {
  return createHash('sha256').update(JSON.stringify({ actor, body })).digest('hex');
}

export function replayCommand(complaint: ComplaintDocument, command: WorkCommand, hash: string) {
  const saved = complaint.workRequests.find(item => item.requestId === command.requestId);
  if (!saved) return false;
  if (saved.hash !== hash) throw new ApiError(409, 'This request reference was already used for different work. Refresh and try again.');
  return true;
}

export function checkVersion(complaint: ComplaintDocument, command: WorkCommand) {
  if (complaint.workVersion !== command.expectedVersion) throw new ApiError(409, 'This issue changed in another session. Refresh before continuing.');
  if (complaint.workRequests.length >= 200) throw new ApiError(409, 'This issue has reached its work update limit. Contact an administrator.');
}

/** Status, evidence, history and the retry receipt commit in one document. */
export async function commitWork(
  complaint: ComplaintDocument,
  command: WorkCommand,
  hash: string,
  changes: Record<string, unknown>,
  events: { type: string; message: string; actorId: mongoose.Types.ObjectId; actorRole?: string; createdAt?: Date }[],
) {
  const versionFilter = command.expectedVersion === 0
    ? { $or: [{ workVersion: 0 }, { workVersion: { $exists: false } }] }
    : { workVersion: command.expectedVersion };
  const now = new Date();
  const snapshot = { ...complaint.toObject(), ...changes };
  const notices = await complaintNotices(snapshot, events.map(event => event.type), now);
  if (
    events.some(event => ['DEPARTMENT_CHANGED', 'FORWARDED'].includes(event.type))
    && snapshot.departmentId
    && (String(snapshot.departmentId) !== String(complaint.departmentId) || events.some(e => e.type === 'FORWARDED'))
  ) {
    notices.push(...await departmentComplaintNotices(snapshot, now));
  }
  const history = events.map(event => ({ ...event, actorRole: event.actorRole || 'SYSTEM', createdAt: event.createdAt || now }));
  const updated = await Complaint.findOneAndUpdate(
    {
      _id: complaint._id,
      ...versionFilter,
      status: complaint.status,
      parentComplaintId: null,
    },
    {
      $set: changes,
      $inc: { workVersion: 1 },
      $push: {
        events: { $each: history },
        notificationOutbox: { $each: notices },
        workRequests: { requestId: command.requestId, hash },
      },
    },
    { new: true },
  );
  if (updated) {
    await notifyCommittedComplaint(updated._id);
    return { complaint: updated, applied: true };
  }
  const current = await Complaint.findById(complaint._id).select('+workRequests');
  if (current && replayCommand(current, command, hash)) return { complaint: current, applied: false };
  throw new ApiError(409, 'This issue changed while saving. Refresh before continuing.');
}

export async function availableOfficers() {
  const profiles = await Officer.find({ active: true });
  const [users, departments, workloads] = await Promise.all([
    User.find({ _id: { $in: profiles.map(item => item.userId) }, active: true, role: 'STAFF' }).select('name'),
    Department.find().select('name'),
    Complaint.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { officerId: { $in: profiles.map(item => item._id) }, status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] } } },
      { $group: { _id: '$officerId', count: { $sum: 1 } } },
    ]),
  ]);
  return profiles.flatMap(profile => {
    const user = users.find(item => item._id.equals(profile.userId));
    if (!user) return [];
    return [{
      id: profile._id.toString(),
      name: user.name,
      departmentId: profile.departmentId.toString(),
      departmentName: departments.find(item => item._id.equals(profile.departmentId))?.name || 'Unconfigured department',
      isDepartmentHead: !!profile.isDepartmentHead,
      designation: profile.designation,
      activeTasks: workloads.find(item => item._id.equals(profile._id))?.count || 0,
    }];
  });
}
