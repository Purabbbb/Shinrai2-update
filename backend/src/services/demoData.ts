import mongoose from 'mongoose';
import { createHash, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { Complaint, Counter } from '../models/complaint.js';
import { Department, Officer, SlaRule, User } from '../models/index.js';
import { config } from '../config.js';
import { seedDemoData } from './seed.js';
import { complaintNotices, deliverNotices, escalateOverdue } from './notifications.js';
import { removeEvidence, storeEvidence, type EvidenceInput } from './evidence.js';

function illustratedEvidence(after: boolean): EvidenceInput {
  const width = 480, height = 270; const raw = Buffer.alloc(height * (width * 3 + 1));
  const font: Record<string, string[]> = { D: ['11110','10001','10001','10001','11110'], E: ['11111','10000','11110','10000','11111'], M: ['10001','11011','10101','10001','10001'], O: ['01110','10001','10001','10001','01110'], B: ['11110','10001','11110','10001','11110'], F: ['11111','10000','11110','10000','10000'], R: ['11110','10001','11110','10100','10010'], A: ['01110','10001','11111','10001','10001'], T: ['11111','00100','00100','00100','00100'], ' ': ['00000','00000','00000','00000','00000'] };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let color = y < 50 ? [35, 30, 51] : [75, 82, 94];
    if (y > 135 && y < 145 && x % 65 < 40) color = [205, 192, 133];
    if (!after && ((x - 250) ** 2 / 110 ** 2 + (y - 175) ** 2 / 48 ** 2 < 1)) color = [34, 39, 50];
    if (after && x > 140 && x < 360 && y > 115 && y < 222) color = [88, 99, 111];
    const offset = y * (width * 3 + 1) + 1 + x * 3; raw[offset] = color[0]!; raw[offset + 1] = color[1]!; raw[offset + 2] = color[2]!;
  }
  const label = after ? 'DEMO AFTER' : 'DEMO BEFORE';
  [...label].forEach((letter, i) => font[letter]!.forEach((row, y) => [...row].forEach((pixel, x) => { if (pixel === '1') for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) { const offset = (14 + y * 4 + dy) * (width * 3 + 1) + 1 + (15 + i * 24 + x * 4 + dx) * 3; raw[offset] = 227; raw[offset + 1] = 209; raw[offset + 2] = 248; } })));
  function chunk(type: string, data: Buffer) { const content = Buffer.concat([Buffer.from(type), data]); let crc = 0xffffffff; for (const value of content) { crc ^= value; for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; } const size = Buffer.alloc(4); size.writeUInt32BE(data.length); const checksum = Buffer.alloc(4); checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0); return Buffer.concat([size, content, checksum]); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const data = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  return { kind: 'image', originalName: after ? 'illustrated-demo-after.png' : 'illustrated-demo-before.png', mimeType: 'image/png', extension: 'png', data, hash: createHash('sha256').update(data).digest('hex') };
}
const concerns = [
  ['Pothole', 'Deep pothole at the market entrance', 'A deep pothole on the busy road forces buses and cyclists to swerve near the market.'],
  ['Garbage', 'Overflowing garbage near the community park', 'Garbage bags and rubbish have accumulated beside the park entrance and need collection.'],
  ['Water Leakage', 'Water pipe leaking beside the footpath', 'A broken water pipe is leaking continuously and leaving a large puddle across the footpath.'],
  ['Broken Streetlight', 'Streetlight not working on the school route', 'The street light is not working and the dark road is unsafe for children returning from school.'],
  ['Drainage', 'Blocked drain causing waterlogging', 'A blocked drain has caused severe waterlogging near the residential crossing after rainfall.'],
  ['Damaged Road', 'Damaged road outside the health centre', 'The damaged road has a rough surface and several cracks near the health centre entrance.'],
  ['Pothole', 'Small pothole beside the service lane', 'A small pothole in the service lane has been growing over the last week and needs patching.'],
  ['Garbage', 'Waste collection needed beside the market', 'Rubbish and overflowing garbage bins are obstructing the walkway behind the shopping area.'],
  ['Accident', 'Reported collision at a busy intersection', 'A road accident and vehicle collision is blocking traffic at the busy intersection. Immediate inspection is needed.'],
  ['Traffic Obstruction', 'Traffic obstruction outside the metro access', 'A fallen barricade is blocking the road and causing a traffic obstruction beside the metro access.'],
  ['Other', 'Public bench requires inspection', 'The public bench at the community square has a loose support and requires maintenance inspection.'],
] as const;
const areas = [ ['Sector 21 market', 28.427, 77.306], ['Sector 15 community park', 28.397, 77.322], ['Old Faridabad crossing', 28.426, 77.321], ['NIT 3 intersection', 28.390, 77.289], ['Sector 16 school road', 28.408, 77.318], ['Bata Chowk metro approach', 28.386, 77.313], ['Ballabhgarh market', 28.339, 77.326], ['Surajkund road', 28.481, 77.283] ] as const;
let active: Promise<unknown> | null = null;
export async function seedShowcase() { if (active) return active; active = createShowcase(); try { return await active; } finally { active = null; } }
async function createShowcase() {
  if (!config.demoMode) throw new Error('Demo data is disabled outside DEMO_MODE.'); await seedDemoData(); await Promise.all([Complaint.init(), Counter.init()]);
  const [citizens, departments, profiles, admin, rules] = await Promise.all([User.find({ isDemo: true, role: 'CITIZEN' }).sort({ email: 1 }), Department.find(), Officer.find({ active: true }).populate('userId', 'name'), User.findOne({ isDemo: true, role: 'ADMIN' }), SlaRule.find()]);
  if (!admin || citizens.length < 10) throw new Error('Seed the demo roles before loading the showcase.');
  let created = 0;
  for (let index = 0; index < 30; index++) {
    const demoKey = `phase9-showcase:${index}`; if (await Complaint.exists({ demoKey })) continue;
    const concern = concerns[index % concerns.length]!; const area = areas[index % areas.length]!; const citizen = citizens[index % citizens.length]!;
    const createdAt = new Date(Date.now() - (index % 5 === 0 ? 2 : (index + 1) * 20) * 3600000); const title = concern[1]; const description = `${concern[2]} This is a synthetic SHINRAI capstone demonstration record, not a real civic report.`;
    async function infer(endpoint: string, body: unknown) { const response = await fetch(`${config.aiServiceUrl}${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) }); if (!response.ok) throw new Error('Start the local AI service before loading the showcase.'); return response.json(); }
    const classification = await infer('/classify', { title, description, hint: concern[0] });
    const urgency = await infer('/urgency', { category: classification.category, text: `${title} ${description}`, nearbyCount: 0, similarCount: 0 });
    const department = departments.find(item => item.categories.includes(classification.category)); const profile = profiles.find(item => item.departmentId.equals(department?._id));
    const cycle = ['AI_ANALYZED', 'ASSIGNED', 'OFFICER_ACCEPTED', 'IN_PROGRESS', 'VERIFICATION_PENDING', 'RESOLVED', 'AI_ANALYZED'];
    const parent = index >= 27 ? await Complaint.findOne({ demoKey: `phase9-showcase:${[0, 5, 12][index - 27]}` }) : null;
    const status = parent ? 'AI_ANALYZED' : profile ? cycle[index % cycle.length]! : 'AI_ANALYZED'; const assigned = !['AI_ANALYZED', 'SUBMITTED'].includes(status);
    const counter = await Counter.findOneAndUpdate({ _id: 'complaints' }, { $inc: { value: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: false });
    const id = new mongoose.Types.ObjectId(); const complaintId = `SHN-${1000 + counter!.value}`;
    const stored = assigned && status !== 'ASSIGNED' ? await storeEvidence([illustratedEvidence(false), ...(['VERIFICATION_PENDING', 'RESOLVED'].includes(status) ? [illustratedEvidence(true)] : [])]) : [];
    const officerUser = profile?.userId as unknown as { _id: mongoose.Types.ObjectId; name: string };
    const workAt = new Date(+createdAt + 20 * 60000), reviewedAt = new Date(+createdAt + (index % 2 ? 1 : 30) * 3600000);
    const deadline = new Date(+createdAt + (rules.find(rule => rule.priority === urgency.level)?.hours || 24) * 3600000);
    const evidence = stored.map((file, i) => ({ _id: new mongoose.Types.ObjectId(), ...file, stage: i ? 'AFTER' : 'BEFORE', uploadedBy: officerUser._id, createdAt: workAt }));
    const resolution = ['VERIFICATION_PENDING', 'RESOLVED'].includes(status) ? { notes: 'Synthetic demo: the field repair was recorded and illustrated before/after evidence supplied for the demonstration.', submittedAt: workAt, submittedBy: officerUser._id } : null;
    const events = [{ type: 'SUBMITTED', message: 'Synthetic demonstration report created. This is not a real incident.', actorId: citizen._id, createdAt }, { type: 'AI_ANALYZED', message: `Prototype text rules identified ${classification.category}.`, actorId: citizen._id, createdAt: new Date(+createdAt + 1000) }];
    if (assigned) events.push({ type: 'ASSIGNED', message: `Demo assignment to ${officerUser.name}.`, actorId: admin._id, createdAt: new Date(+createdAt + 60000) });
    if (assigned && status !== 'ASSIGNED') events.push({ type: 'OFFICER_ACCEPTED', message: 'Demo field assignment accepted.', actorId: officerUser._id, createdAt: new Date(+createdAt + 120000) });
    if (['IN_PROGRESS', 'VERIFICATION_PENDING', 'RESOLVED'].includes(status)) events.push({ type: 'IN_PROGRESS', message: 'Synthetic work progress recorded for the demo.', actorId: officerUser._id, createdAt: workAt });
    if (resolution) events.push({ type: 'RESOLUTION_SUBMITTED', message: 'Synthetic evidence submitted for administrator review.', actorId: officerUser._id, createdAt: workAt });
    if (status === 'RESOLVED') events.push({ type: 'RESOLUTION_VERIFIED', message: 'Synthetic demonstration resolution verified by the demo administrator.', actorId: admin._id, createdAt: reviewedAt });
    try {
      await Complaint.create({ _id: id, demoKey, complaintId, citizenId: citizen._id, clientRequestId: randomUUID(), requestHash: createHash('sha256').update(demoKey).digest('hex'), title, description,
        category: classification.category, reportedCategory: concern[0], status, createdAt: parent ? new Date(Math.max(+parent.createdAt + 1000, +createdAt)) : createdAt,
        location: { label: `${area[0]}, Faridabad`, source: 'MANUAL', point: { type: 'Point', coordinates: [area[2] + (index % 3) * .0005, area[1] + (index % 2) * .0004] } },
        analysisState: 'COMPLETE', analysisStage: 'COMPLETE', analyzedAt: new Date(+createdAt + 1000), aiAnalysis: { ...classification, urgency, duplicateMethod: 'weighted_token_cosine', duplicateSettings: { radiusMeters: 250, threshold: .64, lookbackDays: 90 }, nearbyCount: 0, similarCount: 0, candidates: [] },
        urgencyLevel: urgency.level, urgencyScore: urgency.score, departmentId: department?._id, departmentName: department?.name, slaDeadline: deadline,
        officerId: assigned ? profile!._id : null, officerName: assigned ? officerUser.name : null, assignedAt: assigned ? new Date(+createdAt + 60000) : null,
        ...(parent ? { title: parent.title, description: parent.description, category: parent.category, location: parent.location, aiAnalysis: parent.aiAnalysis, urgencyLevel: parent.urgencyLevel, urgencyScore: parent.urgencyScore, departmentId: parent.departmentId, departmentName: parent.departmentName, slaDeadline: parent.slaDeadline } : {}),
        workEvidence: evidence, resolution, parentComplaintId: parent?._id || null, events,
        resolvedAt: status === 'RESOLVED' ? reviewedAt : null,
        resolutionReviews: status === 'RESOLVED' ? [{ decision: 'VERIFIED', notes: 'Synthetic demonstration only: the illustrated repair record was approved.', reviewedAt, reviewedBy: admin._id, reviewerName: admin.name, submission: resolution, evidence }] : [],
        notificationOutbox: await complaintNotices({ _id: id, complaintId, citizenId: citizen._id, officerId: assigned ? profile!._id : null }, [status === 'RESOLVED' ? 'RESOLUTION_VERIFIED' : status === 'VERIFICATION_PENDING' ? 'RESOLUTION_SUBMITTED' : 'SUBMITTED']),
      }); created++;
    } catch (error) { await removeEvidence(stored); if ((error as { code?: number }).code !== 11000) throw error; }
  }
  await escalateOverdue(); await deliverNotices(Complaint);
  return { created, total: await Complaint.countDocuments({ demoKey: { $regex: '^phase9-showcase:' } }) };
}
