import express, { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { findVisibleComplaint } from '../services/complaintAccess.js';
import { checkVersion, commandHash, commitWork, replayCommand } from '../services/work.js';
import { presentComplaints } from '../services/related.js';
import { removeEvidence, storeEvidence, validateEvidence, type EvidenceInput } from '../services/evidence.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const resolutionRouter = Router();
const inputSchema = z.object({
  requestId: z.string().uuid(),
  expectedVersion: z.number().int().min(0),
  notes: z.string().trim().min(10, 'Provide a resolution note of at least 10 characters.').max(3000),
  suggestAsFaq: z.boolean().optional().default(false),
}).strict();

resolutionRouter.post('/complaints/:id/resolve', authenticate, authorize('STAFF', 'ADMIN'), express.raw({ type: 'multipart/form-data', limit: '6mb' }), asyncHandler(async (req, res) => {
  const complaint = await findVisibleComplaint(req, true);
  let input: unknown = req.body;
  let proof: EvidenceInput | undefined;
  if (req.is('multipart/form-data')) {
    if (!Buffer.isBuffer(req.body)) throw new ApiError(400, 'Invalid resolution form.');
    let form: FormData;
    try { form = await new Response(new Uint8Array(req.body), { headers: { 'Content-Type': req.headers['content-type']! } }).formData(); }
    catch { throw new ApiError(400, 'The resolution form could not be read.'); }
    for (const key of form.keys()) if (!['requestId', 'expectedVersion', 'notes', 'suggestAsFaq', 'proof'].includes(key) || form.getAll(key).length !== 1) throw new ApiError(400, 'Unexpected or repeated resolution field.');
    const version = form.get('expectedVersion');
    if (typeof version !== 'string' || !/^\d+$/.test(version)) throw new ApiError(400, 'A valid workflow version is required.');
    input = {
      requestId: form.get('requestId'),
      expectedVersion: Number(version),
      notes: form.get('notes') ?? '',
      suggestAsFaq: form.get('suggestAsFaq') === 'true',
    };
    const file = form.get('proof');
    if (file) {
      if (typeof file === 'string') throw new ApiError(400, 'Proof must be an image file.');
      proof = await validateEvidence(file, 'image');
    }
  } else if (!req.is('application/json')) {
    throw new ApiError(415, 'Submit JSON or a multipart resolution form.');
  }

  const body = inputSchema.parse(input);
  const actor = req.currentUser!;
  const hash = commandHash(actor._id.toString(), { kind: 'DIRECT_RESOLUTION', ...body, proof: proof ? { hash: proof.hash, name: proof.originalName, mimeType: proof.mimeType } : null });
  if (replayCommand(complaint, body, hash)) { res.json({ complaint: (await presentComplaints([complaint]))[0] }); return; }
  checkVersion(complaint, body);

  if (complaint.parentComplaintId || !['FORWARDED', 'ACCEPTED', 'IN_PROGRESS', 'ESCALATED', 'REOPENED'].includes(complaint.status)) {
    throw new ApiError(409, 'Only an open, forwarded or escalated issue can be marked solved.');
  }

  const stored = proof ? await storeEvidence([proof]) : [];
  let committed = false;
  const now = new Date();
  const previous = complaint.workEvidence.filter(item => item.stage === 'AFTER');
  try {
    const result = await commitWork(
      complaint,
      body,
      hash,
      {
        status: 'SOLVED',
        resolvedAt: now,
        resolutionNotes: body.notes,
        resolutionMethod: actor.role === 'ADMIN' ? 'DIRECT_ADMIN' : 'DIRECT_OFFICER',
        resolvedBy: actor._id,
        resolvedByName: actor.name,
        citizenActionRequired: true,
        resolution: { notes: body.notes, submittedAt: now, submittedBy: actor._id },
        ...(body.suggestAsFaq ? { suggestAsFaq: { suggested: true, suggestedBy: actor._id, suggestedAt: now, publishedArticleId: null } } : {}),
        ...(proof ? { workEvidence: [...complaint.workEvidence.filter(item => item.stage !== 'AFTER').map(item => item.toObject()), { ...stored[0]!, stage: 'AFTER', uploadedBy: actor._id, createdAt: now }] } : {}),
      },
      [{ type: 'SOLVED', actorId: actor._id, actorRole: actor.role, createdAt: now, message: `Marked SOLVED by ${actor.name}. ${body.notes}` }],
    );
    committed = result.applied;
    if (!committed) await removeEvidence(stored);
    else if (proof) await removeEvidence(previous);
    res.json({ complaint: (await presentComplaints([result.complaint]))[0] });
  } catch (error) {
    if (!committed) await removeEvidence(stored);
    throw error;
  }
}));
