import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Incident } from '../models/incident.js';
import { User } from '../models/index.js';
import { config } from '../config.js';
const resultSchema = z.object({ method: z.literal('grayscale_motion_heuristic'), version: z.string().max(80), trainedModel: z.literal(false), label: z.literal('Prototype Detection'),
  events: z.array(z.object({ time: z.number().finite().min(0).max(60), score: z.number().finite().min(0).max(1), motion: z.number().finite().min(0).max(1), reason: z.string().max(300) })).max(8),
  framesAnalyzed: z.number().int().min(3).max(121), duration: z.number().positive().max(60), summary: z.string().max(300), limitations: z.array(z.string().max(300)).max(6) });
export async function processNextVideo() {
  const token = randomUUID(); const now = new Date();
  const item = await Incident.findOneAndUpdate({ $or: [{ state: 'PENDING' }, { state: 'RUNNING', leaseUntil: { $lt: now } }] },
    { $set: { state: 'RUNNING', token, leaseUntil: new Date(+now + 45000), error: null } }, { new: true, sort: { createdAt: 1 } }).select('+frames');
  if (!item) return false;
  try {
    const response = await fetch(`${config.aiServiceUrl}/accident/screen`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ duration: item.duration, frames: item.frames.map(frame => ({ time: frame.time, pixels: frame.pixels })) }), signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Motion service returned ${response.status}.`);
    const result = resultSchema.parse(await response.json());
    if (result.framesAnalyzed !== item.frames.length || result.events.some(event => event.time > item.duration)) throw new Error('Invalid frame analysis response.');
    const admins = result.events.length ? await User.find({ role: 'ADMIN', active: true }).select('_id') : [];
    const notices = admins.length ? [{ key: `video-ready:${item._id}`, type: 'CCTV_REVIEW', title: `Video review required · ${item.cameraId}`, message: 'Prototype motion candidates are ready. Inspect the video before confirming an incident.', createdAt: new Date(), deliveredAt: null,
      recipients: admins.map(admin => ({ userId: admin._id, path: `/admin/cctv/${item._id}` })) }] : [];
    await Incident.updateOne({ _id: item._id, token, state: 'RUNNING' }, { $set: { state: 'COMPLETE', result, token: null, leaseUntil: null, error: null }, $push: { notificationOutbox: { $each: notices } } });
  } catch (error) {
    console.error('Video screening:', (error as Error).message);
    await Incident.updateOne({ _id: item._id, token, state: 'RUNNING' }, { $set: { state: 'FAILED', token: null, leaseUntil: null, error: 'Video screening is unavailable. Your video is saved; retry when the analysis service is available.' } });
  }
  return true;
}
export function startVideoWorker() { let stopped = false; let timer: ReturnType<typeof setTimeout>; const tick = async () => { try { await processNextVideo(); } catch (error) { console.error('Video worker:', (error as Error).message); } if (!stopped) timer = setTimeout(() => { void tick(); }, 1000); }; void tick(); return () => { stopped = true; clearTimeout(timer); }; }
