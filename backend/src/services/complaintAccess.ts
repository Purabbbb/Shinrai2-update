import type { Request } from 'express';
import { Complaint } from '../models/complaint.js';
import { Officer } from '../models/index.js';
import { ApiError } from '../utils/errors.js';

export async function currentOfficer(req: Request) {
  const officer = await Officer.findOne({ userId: req.currentUser!._id, active: true });
  if (!officer) throw new ApiError(403, 'An active department staff profile is required. Contact Administration.');
  return officer;
}

export function complaintVisibility(req: Request) {
  const user = req.currentUser!;
  if (user.role === 'ADMIN') return {};
  if (user.role === 'MENTOR') return { $or: [{ studentId: user._id }, { mentorId: user._id, isConfidential: { $ne: true } }] };
  return { studentId: user._id };
}

export async function findVisibleComplaint(req: Request, commands = false) {
  const id = String(req.params.id);
  const identity = /^(?:MRU|SHN)-\d{4,}$/.test(id)
    ? { complaintId: id }
    : /^[a-f0-9]{24}$/.test(id)
      ? { _id: id }
      : null;
  if (!identity) throw new ApiError(404, 'Issue not found.');

  const user = req.currentUser!;
  let visibility: Record<string, unknown> = complaintVisibility(req);

  if (user.role === 'STAFF') {
    const profile = await Officer.findOne({ userId: user._id, active: true });
    if (commands) {
      if (!profile) throw new ApiError(403, 'An active department staff profile is required.');
      // Staff can work issues assigned to them, or (if Department Head) escalated issues in their department.
      // They can NEVER work issues still in PENDING_MENTOR, RETURNED_TO_REPORTER, or REJECTED.
      const allowedStatus = { $nin: ['SUBMITTED', 'PENDING_MENTOR', 'RETURNED_TO_REPORTER', 'REJECTED'] };
      visibility = profile.isDepartmentHead
        ? { departmentId: profile.departmentId, status: allowedStatus }
        : { officerId: profile._id, status: allowedStatus };
    } else {
      visibility = {
        $or: [
          { studentId: user._id },
          ...(profile ? [{ departmentId: profile.departmentId, status: { $nin: ['SUBMITTED', 'PENDING_MENTOR', 'RETURNED_TO_REPORTER', 'REJECTED'] } }] : []),
        ],
      };
    }
  } else if (user.role === 'MENTOR' && commands) {
    visibility = { mentorId: user._id };
  }

  const query = Complaint.findOne({ ...identity, ...visibility });
  if (commands) query.select('+workRequests');
  const complaint = await query;
  if (!complaint) throw new ApiError(404, 'Issue not found.');
  return complaint;
}

/** Reporter-only actions remain owner-only even if the user also holds another role. */
export async function findReporterComplaint(req: Request) {
  const complaint = await findVisibleComplaint(req);
  if (req.currentUser!.role !== 'ADMIN' && !complaint.studentId.equals(req.currentUser!._id)) {
    throw new ApiError(404, 'Issue not found.');
  }
  return complaint;
}
