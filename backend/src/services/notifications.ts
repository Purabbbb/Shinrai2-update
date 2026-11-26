import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { Complaint, type ComplaintDocument } from '../models/complaint.js';
import { Notification } from '../models/notification.js';
import { enqueueExternalNotification } from './externalNotifications.js';
import { Officer, User } from '../models/index.js';

type ComplaintSource = Pick<ComplaintDocument, '_id' | 'complaintId' | 'citizenId'>
  & Partial<ComplaintContext>
  & { createdAt?: Date; resolutionNotes?: string | null; location?: { label?: string } | null; officerId?: mongoose.Types.ObjectId | null; departmentId?: mongoose.Types.ObjectId | null };
type ComplaintContext = { complaintId: string; title?: string; category?: string | null; locationLabel?: string;
  citizenName?: string; reportedAt?: Date; status?: string; departmentName?: string | null;
  officerName?: string | null; resolvedByName?: string | null; resolvedAt?: Date | null; resolutionMethod?: string | null };
type Recipient = { userId: mongoose.Types.ObjectId; path: string; resolutionSummary?: string };
export type Notice = { key: string; type: string; title: string; message: string; createdAt: Date; deliveredAt: null; recipients: Recipient[]; complaint?: ComplaintContext };

async function complaintContext(complaint: ComplaintSource): Promise<ComplaintContext> {
  const citizen = await User.findById(complaint.citizenId).select('name');
  return { complaintId: complaint.complaintId, title: complaint.title, category: complaint.category,
    locationLabel: complaint.location?.label, citizenName: citizen?.name, reportedAt: complaint.createdAt,
    status: complaint.status, departmentName: complaint.departmentName, officerName: complaint.officerName,
    resolvedByName: complaint.resolvedByName, resolvedAt: complaint.resolvedAt, resolutionMethod: complaint.resolutionMethod };
}
const messages: Record<string, [string, string]> = {
  SUBMITTED: ['Report received', 'Your report and evidence have been saved.'], AI_ANALYZED: ['Analysis ready', 'Your report analysis is ready for review.'],
  ASSIGNED: ['Officer assigned', 'Responsibility for this issue has been assigned to a field officer.'], OFFICER_ACCEPTED: ['Assignment accepted', 'The officer has accepted this issue.'],
  IN_PROGRESS: ['Work has started', 'The officer has started work on this issue.'], RESOLUTION_SUBMITTED: ['Resolution ready for review', 'Work evidence and resolution notes are awaiting administrator verification.'],
  RESOLVED: ['Issue resolved', 'The issue has been marked resolved. Open your complaint to view the resolution record.'],
  RESOLUTION_VERIFIED: ['Resolution verified', 'An administrator verified the work. This issue is now closed.'], RESOLUTION_REJECTED: ['Work returned for correction', 'The resolution requires further work. Open the record for the review reason.'],
  ESCALATED: ['Issue escalated', 'An administrator marked this issue for escalation.'], SLA_BREACHED: ['SLA deadline breached', 'The issue remains open beyond its saved deadline and has been escalated for attention.'],
  PRIORITY_CHANGED: ['Priority updated', 'An administrator updated the priority and deadline.'], DEPARTMENT_CHANGED: ['Department updated', 'An administrator changed the department responsible for this issue.'],
};
export async function complaintNotices(complaint: ComplaintSource, types: string[], now = new Date()): Promise<Notice[]> {
  const selected = [...new Set(types.map(type => type === 'REASSIGNED' ? 'ASSIGNED' : type))].filter(type => messages[type] && !(type === 'RESOLVED' && types.includes('RESOLUTION_VERIFIED'))); if (!selected.length) return [];
  const [admins, officer, children, context] = await Promise.all([User.find({ role: 'ADMIN', active: true }).select('_id'), complaint.officerId ? Officer.findById(complaint.officerId) : null,
    Complaint.find({ parentComplaintId: complaint._id }).select('citizenId complaintId'), complaintContext(complaint)]);
  const officerActive = officer?.active && await User.exists({ _id: officer.userId, role: 'OFFICER', active: true });
  return selected.map(type => {
    const isClosure = type === 'RESOLVED' || type === 'RESOLUTION_VERIFIED';
    const summary = isClosure ? complaint.resolutionNotes?.trim().slice(0, 240) : undefined;
    const routes = new Map<string, Recipient>();
    const add = (userId: mongoose.Types.ObjectId, path: string, privateRecord = false) => routes.set(userId.toString(),
      { userId, path, ...(privateRecord && summary ? { resolutionSummary: summary } : {}) });
    for (const child of children) add(child.citizenId, `/citizen/complaints/${child.complaintId}`);
    add(complaint.citizenId, `/citizen/complaints/${complaint.complaintId}`, true);
    if (officer && officerActive) add(officer.userId, `/officer/complaints/${complaint.complaintId}`, true);
    // Every lifecycle notice reaches admins; closure also reaches linked citizens above.
    for (const admin of admins) add(admin._id, `/admin/complaints/${complaint.complaintId}`, true);
    const [title, baseMessage] = messages[type]!;
    const message = type === 'ASSIGNED' && complaint.officerName ? `Your issue has been assigned to ${complaint.officerName}.`
      : isClosure && complaint.title ? `“${complaint.title}” is resolved. ${type === 'RESOLUTION_VERIFIED' ? 'Verified' : 'Resolved'}${complaint.resolvedByName ? ` by ${complaint.resolvedByName}` : ''}. Open the complaint for the saved work record.` : baseMessage;
    return { key: randomUUID(), type, title: `${title} · #${complaint.complaintId}`, message, complaint: context, createdAt: now, deliveredAt: null, recipients: [...routes.values()] };
  });
}

/** Called only when a saved route changes. No assignment or private access is granted. */
export async function departmentComplaintNotices(complaint: ComplaintSource, now = new Date()): Promise<Notice[]> {
  if (!complaint.departmentId) return [];
  const profiles = await Officer.find({ departmentId: complaint.departmentId, active: true }).select('userId');
  const users = await User.find({ _id: { $in: profiles.map(item => item.userId) }, role: 'OFFICER', active: true }).select('_id');
  if (!users.length) return [];
  return [{ key: randomUUID(), type: 'DEPARTMENT_COMPLAINT', title: `New department complaint · #${complaint.complaintId}`,
    message: `A report has been routed to ${complaint.departmentName || 'your department'}. Review the public report; an administrator will assign responsibility.`,
    complaint: await complaintContext(complaint), createdAt: now, deliveredAt: null,
    recipients: users.map(user => ({ userId: user._id, path: `/community/reports/${complaint.complaintId}` })) }];
}

/** Unique recipient/key delivery makes a crash between delivery and acknowledgment safe. */
export async function deliverNotices(model: mongoose.Model<any>, sourceId?: mongoose.Types.ObjectId) {
  await Notification.init();
  const sources = await model.find({ ...(sourceId ? { _id: sourceId } : {}), notificationOutbox: { $elemMatch: { deliveredAt: null } } }).select('+notificationOutbox').limit(100);
  let count = 0;
  for (const source of sources) for (const notice of source.notificationOutbox) {
    if (notice.deliveredAt) continue;
    for (const recipient of notice.recipients) {
      let saved;
      try { saved = await Notification.findOneAndUpdate({ userId: recipient.userId, key: notice.key }, { $setOnInsert: { userId: recipient.userId, key: notice.key, type: notice.type, title: notice.title, message: notice.message, path: recipient.path, createdAt: notice.createdAt,
        complaint: notice.complaint, resolutionSummary: recipient.resolutionSummary } }, { upsert: true, new: true }); }
      catch (error) { if ((error as { code?: number }).code !== 11000) throw error; saved = await Notification.findOne({ userId: recipient.userId, key: notice.key }); }
      if (!saved) throw new Error('Notification delivery must be retried.');
      await enqueueExternalNotification(saved);
    }
    await model.updateOne({ _id: source._id }, { $set: { 'notificationOutbox.$[entry].deliveredAt': new Date() } }, { arrayFilters: [{ 'entry.key': notice.key, 'entry.deliveredAt': null }], timestamps: false });
    count++;
  }
  return count;
}

export async function escalateOverdue(now = new Date()) {
  const overdue = await Complaint.find({ parentComplaintId: null, status: { $ne: 'RESOLVED' }, slaDeadline: { $ne: null, $lt: now },
    $expr: { $ne: ['$slaDeadline', { $ifNull: ['$slaNotifiedDeadline', null] }] } }).limit(100);
  let count = 0;
  for (const complaint of overdue) {
    const notices = await complaintNotices(complaint, ['SLA_BREACHED'], now);
    const update = await Complaint.updateOne({ _id: complaint._id, parentComplaintId: null, status: { $ne: 'RESOLVED' }, slaDeadline: complaint.slaDeadline,
      $expr: { $and: [
        { $ne: ['$slaDeadline', { $ifNull: ['$slaNotifiedDeadline', null] }] },
        { $eq: [{ $ifNull: ['$workVersion', 0] }, complaint.workVersion] },
      ] } }, {
      $set: { slaBreachedAt: now, slaNotifiedDeadline: complaint.slaDeadline, ...(!complaint.escalation ? { escalation: { reason: 'Automatic escalation: the saved SLA deadline has passed.', at: now, by: complaint.citizenId, name: 'SHINRAI SLA monitor' } } : {}) },
      $push: { notificationOutbox: { $each: notices }, events: { type: 'SLA_BREACHED', message: 'The saved SLA deadline passed. In-app escalation alerts were queued for the reporting citizen, assigned officer and administrators.', actorId: complaint.citizenId, createdAt: now } },
    });
    count += update.modifiedCount;
  }
  return count;
}

export function startNotificationWorker(extraSources: mongoose.Model<any>[] = []) {
  let stopped = false; let timer: ReturnType<typeof setTimeout>;
  const tick = async () => {
    try { await escalateOverdue(); await deliverNotices(Complaint); for (const source of extraSources) await deliverNotices(source); }
    catch (error) { console.error('Notification worker:', (error as Error).message); }
    if (!stopped) timer = setTimeout(() => { void tick(); }, 3000);
  };
  void tick(); return () => { stopped = true; clearTimeout(timer); };
}

/** Fast path after a committed mutation; outbox retries recover DB/provider queue outages. */
export async function notifyCommittedComplaint(id: mongoose.Types.ObjectId) {
  try { await deliverNotices(Complaint, id); }
  catch { console.error('Complaint notification remains queued for retry.'); }
}
