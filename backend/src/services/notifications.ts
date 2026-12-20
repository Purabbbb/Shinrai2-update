import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { Complaint, type ComplaintDocument } from '../models/complaint.js';
import { Notification } from '../models/notification.js';
import { enqueueExternalNotification } from './externalNotifications.js';
import { Officer, User } from '../models/index.js';
import { universityConfig } from '../universityConfig.js';

type ComplaintSource = Pick<ComplaintDocument, '_id' | 'complaintId' | 'studentId'>
  & Partial<ComplaintContext>
  & {
    createdAt?: Date;
    resolutionNotes?: string | null;
    location?: { label?: string } | null;
    officerId?: mongoose.Types.ObjectId | null;
    departmentId?: mongoose.Types.ObjectId | null;
    mentorId?: mongoose.Types.ObjectId | null;
    reporterRole?: string;
    isConfidential?: boolean;
  };

type ComplaintContext = {
  complaintId: string;
  title?: string;
  category?: string | null;
  locationLabel?: string;
  citizenName?: string;
  reportedAt?: Date;
  status?: string;
  departmentName?: string | null;
  officerName?: string | null;
  resolvedByName?: string | null;
  resolvedAt?: Date | null;
  resolutionMethod?: string | null;
};

type Recipient = { userId: mongoose.Types.ObjectId; path: string; resolutionSummary?: string };
export type Notice = { key: string; type: string; title: string; message: string; createdAt: Date; deliveredAt: null; recipients: Recipient[]; complaint?: ComplaintContext };

async function complaintContext(complaint: ComplaintSource): Promise<ComplaintContext> {
  const reporter = await User.findById(complaint.studentId).select('name');
  return {
    complaintId: complaint.complaintId,
    title: complaint.title,
    category: complaint.category,
    locationLabel: complaint.location?.label,
    citizenName: reporter?.name,
    reportedAt: complaint.createdAt,
    status: complaint.status,
    departmentName: complaint.departmentName,
    officerName: complaint.officerName,
    resolvedByName: complaint.resolvedByName,
    resolvedAt: complaint.resolvedAt,
    resolutionMethod: complaint.resolutionMethod,
  };
}

const messages: Record<string, [string, string]> = {
  SUBMITTED: ['Issue submitted', 'Your campus issue has been recorded.'],
  PENDING_MENTOR: ['Awaiting mentor review', 'Your issue has been sent to your assigned mentor for review.'],
  FORWARDED: ['Forwarded to department', 'This issue has been forwarded to the responsible department.'],
  RETURNED_TO_REPORTER: ['More details requested', 'Your mentor returned this issue for additional details.'],
  REJECTED: ['Issue closed by mentor', 'Your mentor closed this issue with a note.'],
  ACCEPTED: ['Accepted by department', 'Department staff have accepted this issue.'],
  IN_PROGRESS: ['Work in progress', 'Department staff have started working on this issue.'],
  EMERGENCY_CRISIS: ['URGENT: Emergency / Crisis alert', 'An emergency / crisis report requires immediate attention.'],
  SOLVED: ['Marked solved', 'Department staff marked this issue as solved. Please confirm or reopen if unresolved.'],
  CLOSED: ['Issue confirmed & closed', 'The reporter confirmed the resolution and closed the issue.'],
  NOT_SOLVED: ['Marked not solved — escalated', 'Department staff marked this issue as not solved; it has been escalated.'],
  REOPENED: ['Issue reopened — escalated', 'The reporter reopened this issue; it has been escalated for review.'],
  ESCALATED: ['Issue escalated', 'This issue has been escalated to the next authority level.'],
  SLA_BREACHED: ['SLA deadline passed — escalated', 'The SLA deadline passed; this issue has been automatically escalated.'],
  PRIORITY_CHANGED: ['Priority updated', 'The priority and SLA deadline for this issue were updated.'],
  DEPARTMENT_CHANGED: ['Department updated', 'The responsible department for this issue was updated.'],
};

export async function complaintNotices(complaint: ComplaintSource, types: string[], now = new Date()): Promise<Notice[]> {
  const selected = [...new Set(types)].filter(type => messages[type]);
  if (!selected.length) return [];

  const [admins, officer, deptHeads, children, context] = await Promise.all([
    User.find({ role: 'ADMIN', active: true }).select('_id'),
    complaint.officerId ? Officer.findById(complaint.officerId) : null,
    complaint.departmentId ? Officer.find({ departmentId: complaint.departmentId, isDepartmentHead: true, active: true }).select('userId') : [],
    Complaint.find({ parentComplaintId: complaint._id }).select('studentId complaintId'),
    complaintContext(complaint),
  ]);

  const reporterBase = complaint.reporterRole === 'FACULTY' ? '/faculty/complaints' : '/student/complaints';

  return selected.map(type => {
    const isClosure = type === 'SOLVED' || type === 'CLOSED';
    const summary = isClosure ? complaint.resolutionNotes?.trim().slice(0, 240) : undefined;
    const routes = new Map<string, Recipient>();
    const add = (userId: mongoose.Types.ObjectId, path: string, privateRecord = false) =>
      routes.set(userId.toString(), { userId, path, ...(privateRecord && summary ? { resolutionSummary: summary } : {}) });

    for (const child of children) add(child.studentId, `/student/complaints/${child.complaintId}`);
    add(complaint.studentId, `${reporterBase}/${complaint.complaintId}`, true);
    if (complaint.mentorId && !complaint.isConfidential && ['PENDING_MENTOR', 'SUBMITTED', 'ESCALATED', 'REOPENED'].includes(type)) {
      add(complaint.mentorId, `/mentor/complaints/${complaint.complaintId}`, true);
    }
    if (officer?.active) add(officer.userId, `/staff/complaints/${complaint.complaintId}`, true);
    if (['ESCALATED', 'NOT_SOLVED', 'REOPENED', 'SLA_BREACHED', 'FORWARDED', 'EMERGENCY_CRISIS'].includes(type)) {
      for (const head of deptHeads) add(head.userId, `/staff/complaints/${complaint.complaintId}`, true);
    }
    for (const admin of admins) add(admin._id, `/admin/complaints/${complaint.complaintId}`, true);

    const [title, baseMessage] = messages[type]!;
    const message = isClosure && complaint.title
      ? `“${complaint.title}” was marked ${type === 'CLOSED' ? 'closed' : 'solved'}.`
      : baseMessage;

    return {
      key: randomUUID(),
      type,
      title: `${title} · #${complaint.complaintId}`,
      message,
      complaint: context,
      createdAt: now,
      deliveredAt: null,
      recipients: [...routes.values()],
    };
  });
}

export async function departmentComplaintNotices(complaint: ComplaintSource, now = new Date()): Promise<Notice[]> {
  if (!complaint.departmentId) return [];
  const profiles = await Officer.find({ departmentId: complaint.departmentId, active: true }).select('userId');
  const users = await User.find({ _id: { $in: profiles.map(item => item.userId) }, role: 'STAFF', active: true }).select('_id');
  if (!users.length) return [];
  return [{
    key: randomUUID(),
    type: 'DEPARTMENT_COMPLAINT',
    title: `New department issue · #${complaint.complaintId}`,
    message: `An issue has been forwarded to ${complaint.departmentName || 'your department'}.`,
    complaint: await complaintContext(complaint),
    createdAt: now,
    deliveredAt: null,
    recipients: users.map(user => ({ userId: user._id, path: `/staff/complaints/${complaint.complaintId}` })),
  }];
}

export async function deliverNotices(model: mongoose.Model<any>, sourceId?: mongoose.Types.ObjectId) {
  await Notification.init();
  const sources = await model.find({ ...(sourceId ? { _id: sourceId } : {}), notificationOutbox: { $elemMatch: { deliveredAt: null } } }).select('+notificationOutbox').limit(100);
  let count = 0;
  for (const source of sources) {
    for (const notice of source.notificationOutbox) {
      if (notice.deliveredAt) continue;
      for (const recipient of notice.recipients) {
        let saved;
        try {
          saved = await Notification.findOneAndUpdate(
            { userId: recipient.userId, key: notice.key },
            {
              $setOnInsert: {
                userId: recipient.userId,
                key: notice.key,
                type: notice.type,
                title: notice.title,
                message: notice.message,
                path: recipient.path,
                createdAt: notice.createdAt,
                complaint: notice.complaint,
                resolutionSummary: recipient.resolutionSummary,
              },
            },
            { upsert: true, new: true },
          );
        } catch (error) {
          if ((error as { code?: number }).code !== 11000) throw error;
          saved = await Notification.findOne({ userId: recipient.userId, key: notice.key });
        }
        if (!saved) throw new Error('Notification delivery must be retried.');
        await enqueueExternalNotification(saved);
      }
      await model.updateOne(
        { _id: source._id },
        { $set: { 'notificationOutbox.$[entry].deliveredAt': new Date() } },
        { arrayFilters: [{ 'entry.key': notice.key, 'entry.deliveredAt': null }], timestamps: false },
      );
      count++;
    }
  }
  return count;
}

export async function escalateOverdue(now = new Date()) {
  const overdue = await Complaint.find({
    parentComplaintId: null,
    status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] },
    slaDeadline: { $ne: null, $lt: now },
    $expr: { $ne: ['$slaDeadline', { $ifNull: ['$slaNotifiedDeadline', null] }] },
  }).limit(100);

  let count = 0;
  for (const complaint of overdue) {
    const nextLevel = Math.min(2, (complaint.escalationLevel || 0) + 1);
    const notices = await complaintNotices({ ...complaint.toObject(), status: 'ESCALATED' }, ['SLA_BREACHED'], now);
    const update = await Complaint.updateOne(
      {
        _id: complaint._id,
        parentComplaintId: null,
        status: { $nin: ['SOLVED', 'CLOSED', 'REJECTED'] },
        slaDeadline: complaint.slaDeadline,
        $expr: {
          $and: [
            { $ne: ['$slaDeadline', { $ifNull: ['$slaNotifiedDeadline', null] }] },
            { $eq: [{ $ifNull: ['$workVersion', 0] }, complaint.workVersion] },
          ],
        },
      },
      {
        $set: {
          status: 'ESCALATED',
          escalationLevel: nextLevel,
          slaBreachedAt: now,
          slaNotifiedDeadline: complaint.slaDeadline,
          escalation: {
            reason: `Automatic SLA escalation (Level ${nextLevel}): deadline passed.`,
            at: now,
            by: complaint.studentId,
            name: `${universityConfig.shortName} SLA Monitor`,
          },
        },
        $push: {
          notificationOutbox: { $each: notices },
          events: {
            type: 'SLA_BREACHED',
            message: `SLA deadline passed. Automatically escalated to Level ${nextLevel} (${nextLevel === 1 ? 'Department Head' : 'University Admin'}).`,
            actorId: complaint.studentId,
            actorRole: 'SYSTEM',
            createdAt: now,
          },
        },
      },
    );
    count += update.modifiedCount;
  }
  return count;
}

export function startNotificationWorker(extraSources: mongoose.Model<any>[] = []) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const tick = async () => {
    try {
      await escalateOverdue();
      await deliverNotices(Complaint);
      for (const source of extraSources) await deliverNotices(source);
    } catch (error) {
      console.error('Notification worker:', (error as Error).message);
    }
    if (!stopped) timer = setTimeout(() => { void tick(); }, 3000);
  };
  void tick();
  return () => { stopped = true; clearTimeout(timer); };
}

export async function notifyCommittedComplaint(id: mongoose.Types.ObjectId) {
  try { await deliverNotices(Complaint, id); }
  catch { console.error('Complaint notification remains queued for retry.'); }
}
