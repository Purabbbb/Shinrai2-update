import type { Request } from 'express';
import { Complaint } from '../models/complaint.js';
import { Officer } from '../models/index.js';
import { ApiError } from '../utils/errors.js';

export async function currentOfficer(req: Request) {
  const officer = await Officer.findOne({ userId: req.currentUser!._id, active: true });
  if (!officer) throw new ApiError(403, 'An active officer profile is required. Contact an administrator.');
  return officer;
}

export function complaintVisibility(req: Request) {
  return req.currentUser!.role === 'ADMIN' ? {} : { citizenId: req.currentUser!._id };
}

export async function findVisibleComplaint(req: Request, commands = false) {
  const id = String(req.params.id);
  const identity = /^SHN-\d{4,}$/.test(id) ? { complaintId: id } : /^[a-f0-9]{24}$/.test(id) ? { _id: id } : null;
  if (!identity) throw new ApiError(404, 'Complaint not found.');
  let visibility: Record<string, unknown> = complaintVisibility(req);
  if (req.currentUser!.role === 'OFFICER') {
    // Personal ownership permits reading one's own case, never performing field commands.
    if (commands) visibility = { officerId: (await currentOfficer(req))._id };
    else {
      const profile = await Officer.findOne({ userId: req.currentUser!._id, active: true }).select('_id');
      visibility = { $or: [{ citizenId: req.currentUser!._id }, ...(profile ? [{ officerId: profile._id }] : [])] };
    }
  }
  const query = Complaint.findOne({ ...identity, ...visibility });
  if (commands) query.select('+workRequests');
  const complaint = await query;
  if (!complaint) throw new ApiError(404, 'Complaint not found.');
  return complaint;
}

/** Personal report actions remain owner-only even when the reporter also works as an officer. */
export async function findReporterComplaint(req: Request) {
  const complaint = await findVisibleComplaint(req);
  if (req.currentUser!.role !== 'ADMIN' && !complaint.citizenId.equals(req.currentUser!._id)) throw new ApiError(404, 'Complaint not found.');
  return complaint;
}
