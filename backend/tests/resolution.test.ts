import { before, after, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
process.env.NODE_ENV = 'test'; process.env.DEMO_MODE = 'true'; process.env.JWT_SECRET = 'resolution-notification-integration-test-secret';
const { createApp } = await import('../dist/app.js'); const { config } = await import('../dist/config.js');
const { seedDemoData } = await import('../dist/services/seed.js');
const { Complaint, Counter } = await import('../dist/models/complaint.js'); const { User, Officer, Department } = await import('../dist/models/index.js');
const { Notification } = await import('../dist/models/notification.js'); const { NotificationDelivery } = await import('../dist/models/notificationDelivery.js');
const { deliverNotices } = await import('../dist/services/notifications.js');
const { processNextExternalDelivery, configureExternalChannels, registerNotificationChannel } = await import('../dist/services/externalNotifications.js');
let db: MongoMemoryServer; let server: Server; let uri: string; let base: string; let citizen: string; let stranger: string; let admin: string; let officer: string; let alternate: string;
let citizenId: string; let strangerId: string; let adminId: string; let officerId: string; let profileId: string; let alternateId: string; let roadsId: string;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
async function request(url: string, body?: unknown, cookie = citizen) { const form = body instanceof FormData; const r = await fetch(base + url, { method: body === undefined ? 'GET' : 'POST', headers: { Cookie: cookie || '', ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: form ? body : JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; }
const command = (item: any, fields: any = {}) => ({ requestId: randomUUID(), expectedVersion: item.workVersion, ...fields });
async function start() { server = createApp().listen(0, '127.0.0.1'); await new Promise<void>(r => server.once('listening', r)); base = `http://127.0.0.1:${(server.address() as any).port}/api`; }
async function stop() { await new Promise<void>(r => { server.close(() => r()); server.closeAllConnections(); }); }
async function create(ready = false, cookie = citizen) { const result = await request('/complaints', { clientRequestId: randomUUID(), title: 'Resolution flow pothole near crossing', description: 'A deep pothole near the crossing needs inspection and road repairs.', location: { label: 'Private test landmark', latitude: 28.4, longitude: 77.3, source: 'MANUAL' } }, cookie); assert.equal(result.status, 201);
  if (ready) await Complaint.updateOne({ _id: result.data.complaint.id }, { $set: { status: 'AI_ANALYZED', analysisState: 'COMPLETE', departmentId: roadsId, departmentName: 'Roads & Infrastructure', analyzedAt: new Date() } });
  return (await request(`/complaints/${result.data.complaint.complaintId}`, undefined, cookie)).data.complaint;
}
async function assign(item: any) { const result = await request(`/complaints/${item.complaintId}/assign`, command(item, { officerId: profileId }), admin); assert.equal(result.status, 200); return result.data.complaint; }
function proof(item: any, token = randomUUID()) { const form = new FormData(); form.set('requestId', token); form.set('expectedVersion', String(item.workVersion)); form.set('notes', 'Road surface repaired and inspected.'); form.set('proof', new Blob([png], { type: 'image/png' }), 'proof.png'); return form; }
async function noticeCount(id: string, type: string, userId?: string) { return Notification.countDocuments({ title: { $regex: id }, type, ...(userId ? { userId } : {}) }); }
before(async () => {
  config.uploadDir = await mkdtemp(path.resolve('.data/resolution-test-')); db = await MongoMemoryServer.create({ binary: { version: '8.0.13', downloadDir: path.resolve('.cache/mongodb') } }); uri = db.getUri('resolution_flow'); await mongoose.connect(uri); await seedDemoData(); await Promise.all([Complaint.init(), Counter.init(), Notification.init(), NotificationDelivery.init()]);
  const original = (await User.findOne({ email: 'admin@shinrai.demo' }).select('+passwordHash'))!; adminId = original._id.toString(); await User.create({ name: 'Second Administrator', email: 'admin-two@example.com', role: 'ADMIN', passwordHash: original.passwordHash });
  await User.create({ name: 'Disabled Administrator', email: 'admin-disabled@example.com', role: 'ADMIN', active: false, passwordHash: original.passwordHash });
  roadsId = (await Department.findOne({ code: 'ROADS' }))!._id.toString(); officerId = (await User.findOne({ email: 'officer@shinrai.demo' }))!._id.toString(); profileId = (await Officer.findOne({ userId: officerId }))!._id.toString();
  const replacement = await User.create({ name: 'Replacement Officer', email: 'replacement@example.com', role: 'OFFICER', passwordHash: original.passwordHash }); alternateId = (await Officer.create({ userId: replacement._id, departmentId: roadsId }))._id.toString();
  await start(); const login = async (email: string) => (await request('/auth/login', { email, password: config.demoPassword }, '')).cookie!;
  citizen = await login('citizen@shinrai.demo'); officer = await login('officer@shinrai.demo'); admin = await login('admin@shinrai.demo'); alternate = await login('replacement@example.com');
  citizenId = (await request('/auth/me')).data.user.id;
  const outsider = await request('/auth/register', { name: 'Other Citizen', email: 'private-citizen@example.com', password: 'OtherCitizenPass42' }, ''); stranger = outsider.cookie!; strangerId = outsider.data.user.id;
});
after(async () => { if (server) await stop(); await mongoose.disconnect(); if (db) await db.stop(); });

test('new reports immediately notify all active admins and appear before analysis in the unassigned dashboard', async () => {
  const item = await create(); assert.equal(item.status, 'SUBMITTED'); assert.equal(item.analysisState, 'PENDING');
  assert.equal(await noticeCount(item.complaintId, 'SUBMITTED'), 3); // two active admins and original citizen
  assert.equal(await noticeCount(item.complaintId, 'SUBMITTED', adminId), 1);
  const queue = await request(`/admin/workflow?search=${item.complaintId}`, undefined, admin); assert.equal(queue.status, 200); assert.equal(queue.data.complaints[0].complaintId, item.complaintId);
  assert.equal((await request('/admin/workflow', undefined, citizen)).status, 403); assert.equal((await request(`/complaints/${item.complaintId}`, undefined, stranger)).status, 404);
  assert.equal((await request('/complaints', undefined, stranger)).data.total, 0); assert.equal((await request('/officer/tasks', undefined, officer)).data.total, 0);
  assert.equal(await NotificationDelivery.countDocuments(), 0);
});

test('assignment is admin-only and delivers one notice to the officer, citizen and admins on replay', async () => {
  const item = await create(true); const fields = command(item, { officerId: profileId });
  for (const cookie of [citizen, officer]) assert.equal((await request(`/complaints/${item.complaintId}/assign`, fields, cookie)).status, 403);
  const saved = await request(`/complaints/${item.complaintId}/assign`, fields, admin); assert.equal(saved.status, 200); assert.equal(saved.data.complaint.assignedOfficerId, profileId); assert.ok(saved.data.complaint.assignedAt);
  assert.equal((await request(`/complaints/${item.complaintId}/assign`, fields, admin)).status, 200); assert.equal(await noticeCount(item.complaintId, 'ASSIGNED'), 4);
  const notice = await Notification.findOne({ userId: citizenId, type: 'ASSIGNED', title: { $regex: item.complaintId } }); assert.match(notice!.message, /Vikram Singh/);
  assert.equal((await request(`/admin/workflow?view=unassigned&search=${item.complaintId}`, undefined, admin)).data.total, 0);
  assert.equal((await request(`/admin/workflow?view=assigned&search=${item.complaintId}`, undefined, admin)).data.total, 1);
  assert.equal((await request(`/officer/tasks?search=${item.complaintId}`, undefined, officer)).data.total, 1);
  assert.equal((await request(`/officer/tasks?search=${item.complaintId}`, undefined, alternate)).data.total, 0);
});

test('direct optional resolution is ownership protected, idempotent, private and reflected in linked citizen and dashboard views', async () => {
  const item = await assign(await create(true)); const child = await create(true, stranger); await Complaint.updateOne({ _id: child.id }, { $set: { parentComplaintId: item.id } });
  const before = (await request('/officer/summary', undefined, officer)).data.stats.completed;
  const body = command(item); for (const [cookie, status] of [[citizen, 403], [stranger, 403], [alternate, 404], ['', 401]] as const) assert.equal((await request(`/complaints/${item.complaintId}/resolve`, body, cookie)).status, status);
  const saved = await request(`/complaints/${item.complaintId}/resolve`, body, officer); assert.equal(saved.status, 200); assert.equal(saved.data.complaint.status, 'RESOLVED'); assert.equal(saved.data.complaint.resolutionMethod, 'DIRECT_OFFICER'); assert.equal(saved.data.complaint.resolutionNotes, ''); assert.ok(saved.data.complaint.resolvedAt);
  assert.equal((await request(`/complaints/${item.complaintId}/resolve`, body, officer)).status, 200); assert.equal((await request(`/complaints/${item.complaintId}/resolve`, { ...body, notes: 'Different result' }, officer)).status, 409);
  assert.equal(await noticeCount(item.complaintId, 'RESOLVED'), 5); assert.equal(await noticeCount(item.complaintId, 'RESOLVED', adminId), 1);
  const linked = (await request(`/complaints/${child.complaintId}`, undefined, stranger)).data.complaint; assert.equal(linked.status, 'RESOLVED'); assert.equal(linked.assignment.officerName, 'Vikram Singh'); assert.equal(linked.resolution, null); assert.equal(linked.workEvidence.length, 0);
  assert.ok(await Notification.exists({ userId: strangerId, type: 'RESOLVED', path: `/citizen/complaints/${child.complaintId}` }));
  assert.equal((await request('/officer/summary', undefined, officer)).data.stats.completed, before + 1);
  assert.equal((await request(`/officer/tasks?search=${item.complaintId}`, undefined, officer)).data.total, 0);
  assert.equal((await request(`/officer/tasks?search=${item.complaintId}&status=RESOLVED`, undefined, officer)).data.total, 1);
  assert.equal((await request(`/admin/workflow?view=resolved&search=${item.complaintId}`, undefined, admin)).data.total, 1);
  assert.equal((await request('/citizen/summary', undefined, stranger)).data.stats.resolved, 1);
});

test('concurrent proof retries save one private image and resolution survives API and Mongo reconnect', async () => {
  const item = await assign(await create(true)); const token = randomUUID(); const files = (await readdir(config.uploadDir)).length;
  const results = await Promise.all([request(`/complaints/${item.complaintId}/resolve`, proof(item, token), officer), request(`/complaints/${item.complaintId}/resolve`, proof(item, token), officer)]); assert.ok(results.every(result => result.status === 200));
  const saved = results[0]!.data.complaint; assert.equal(saved.workEvidence.length, 1); assert.equal((await readdir(config.uploadDir)).length, files + 1); assert.equal(saved.events.filter((event: any) => event.type === 'RESOLVED').length, 1);
  const url = saved.workEvidence[0].url.replace('/api', ''); const bytes = async () => Buffer.from(await (await fetch(base + url, { headers: { Cookie: citizen } })).arrayBuffer()); assert.deepEqual(await bytes(), png);
  assert.equal((await request(url, undefined, stranger)).status, 404);
  await stop(); await mongoose.disconnect(); await mongoose.connect(uri); await start();
  assert.deepEqual((await request(`/complaints/${item.complaintId}`)).data.complaint, saved); assert.deepEqual(await bytes(), png);
});

test('a reassignment versus resolution race has one winner and deactivated officers cannot resolve', async () => {
  const item = await assign(await create(true)); const results = await Promise.all([request(`/complaints/${item.complaintId}/assign`, command(item, { officerId: alternateId }), admin), request(`/complaints/${item.complaintId}/resolve`, command(item), officer)]);
  assert.equal(results.filter(result => result.status === 200).length, 1); assert.ok(results.some(result => [404, 409].includes(result.status)));
  const next = await assign(await create(true)); await Officer.updateOne({ _id: profileId }, { $set: { active: false } }); assert.equal((await request(`/complaints/${next.complaintId}/resolve`, command(next), officer)).status, 403); await Officer.updateOne({ _id: profileId }, { $set: { active: true } });
  const adminResult = await request(`/complaints/${next.complaintId}/resolve`, command(next, { notes: 'Administrator confirmed the repair.' }), admin); assert.equal(adminResult.status, 200); assert.equal(adminResult.data.complaint.resolutionMethod, 'DIRECT_ADMIN');
});

test('verification closure also notifies admins without double-notifying RESOLVED and VERIFIED', async () => {
  let item = await assign(await create(true));
  const act = async (action: string, notes?: string) => { const result = await request(`/complaints/${item.complaintId}/work`, command(item, { action, ...(notes ? { notes } : {}) }), officer); assert.equal(result.status, 200); item = result.data.complaint; };
  const image = async (stage: string) => { const data = new FormData(); data.set('requestId', randomUUID()); data.set('expectedVersion', String(item.workVersion)); data.set('stage', stage); data.set('image', new Blob([png], { type: 'image/png' }), 'review.png'); const result = await request(`/complaints/${item.complaintId}/work-evidence`, data, officer); assert.equal(result.status, 200); item = result.data.complaint; };
  await act('ACCEPT'); await image('BEFORE'); await act('START'); await image('AFTER'); await act('SUBMIT_RESOLUTION', 'The road surface has been repaired for inspection.');
  assert.equal((await request(`/complaints/${item.complaintId}/resolve`, command(item), officer)).status, 409);
  const rejected = await request(`/complaints/${item.complaintId}/review`, command(item, { decision: 'REJECT', notes: 'Please correct the surface before final verification.' }), admin); assert.equal(rejected.status, 200); item = rejected.data.complaint;
  for (const cookie of [officer, admin]) assert.equal((await request(`/complaints/${item.complaintId}/resolve`, command(item), cookie)).status, 409);
  await image('AFTER'); await act('SUBMIT_RESOLUTION', 'The returned repair has been corrected for inspection.');
  const result = await request(`/complaints/${item.complaintId}/review`, command(item, { decision: 'VERIFY', notes: 'Both photographs and repaired surface reviewed.' }), admin); assert.equal(result.status, 200); assert.equal(result.data.complaint.resolutionMethod, 'VERIFIED');
  assert.equal(await noticeCount(item.complaintId, 'RESOLUTION_VERIFIED', adminId), 1); assert.equal(await noticeCount(item.complaintId, 'RESOLVED'), 0);
});

test('configured email, SMS and WhatsApp gateways retry independently with stable idempotency keys', async () => {
  const received: any[] = []; let fail = true;
  const gateway = createServer(async (req, res) => { let body = ''; for await (const chunk of req) body += chunk; received.push({ ...JSON.parse(body), key: req.headers['idempotency-key'], auth: req.headers.authorization }); if (fail) { fail = false; res.writeHead(503).end(); } else res.writeHead(204).end(); });
  await new Promise<void>(r => gateway.listen(0, '127.0.0.1', r));
  const channels = ['email', 'sms', 'whatsapp'] as const;
  try {
    for (const channel of channels) { process.env[`NOTIFICATION_${channel.toUpperCase()}_WEBHOOK_URL`] = `http://127.0.0.1:${(gateway.address() as any).port}`; process.env[`NOTIFICATION_${channel.toUpperCase()}_TOKEN`] = 'integration-gateway-test-token-only'; }
    configureExternalChannels();
    await User.updateOne({ _id: citizenId }, { $set: Object.fromEntries(channels.map(channel => [`notificationChannels.${channel}`, { enabled: true, address: channel === 'email' ? 'verified@example.com' : '+919876543210', verifiedAt: new Date() }])) });
    const item = await create(); const notices = await Notification.find({ userId: citizenId, title: { $regex: item.complaintId } }); const ids = notices.map(item => item._id); assert.equal(await NotificationDelivery.countDocuments({ notificationId: { $in: ids } }), 3);
    while (await processNextExternalDelivery()) {};
    const retry = await NotificationDelivery.findOne({ notificationId: { $in: ids }, state: 'PENDING' }); assert.ok(retry); assert.equal(retry.attempts, 1); assert.ok(retry.nextAttemptAt > new Date());
    await processNextExternalDelivery(new Date(+retry.nextAttemptAt + 1)); assert.equal(await NotificationDelivery.countDocuments({ notificationId: { $in: ids }, state: 'SENT' }), 3);
    assert.equal(received.length, 4); assert.equal(received[0].key, received[3].key); assert.ok(received.every(item => item.auth === 'Bearer integration-gateway-test-token-only' && item.url.includes('/citizen/complaints/')));
    const exposed = await request('/notifications/deliveries', undefined, admin); assert.equal(exposed.status, 200); assert.ok(exposed.data.deliveries.every((item: any) => item.destination === undefined && item.token === undefined));
  } finally {
    for (const channel of channels) { registerNotificationChannel(channel, { send: async () => {} })(); delete process.env[`NOTIFICATION_${channel.toUpperCase()}_WEBHOOK_URL`]; delete process.env[`NOTIFICATION_${channel.toUpperCase()}_TOKEN`]; }
    await User.updateOne({ _id: citizenId }, { $set: Object.fromEntries(channels.map(channel => [`notificationChannels.${channel}.enabled`, false])) });
    await new Promise<void>(r => gateway.close(() => r()));
  }
});

test('external retries recover expired leases, respect opt-out and expose protected dead-letter retry', async () => {
  let sent = 0; const unregister = registerNotificationChannel('email', { send: async () => { sent++; throw new Error('Provider unavailable'); } });
  try {
    await User.updateOne({ _id: citizenId }, { $set: { 'notificationChannels.email': { enabled: true, address: 'verified@example.com', verifiedAt: new Date() } } });
    const item = await create(); const notice = await Notification.findOne({ userId: citizenId, title: { $regex: item.complaintId } }); const job = (await NotificationDelivery.findOne({ notificationId: notice!._id }))!;
    await NotificationDelivery.updateOne({ _id: job._id }, { $set: { state: 'RUNNING', token: 'interrupted-worker', leaseUntil: new Date(Date.now() - 1000) } });
    await Promise.all([processNextExternalDelivery(), processNextExternalDelivery()]); assert.equal(sent, 1);
    for (let i = 0; i < 5; i++) { const pending = (await NotificationDelivery.findById(job._id))!; await processNextExternalDelivery(new Date(+pending.nextAttemptAt + 1)); }
    assert.equal((await NotificationDelivery.findById(job._id))!.state, 'FAILED'); assert.equal(sent, 6);
    assert.equal((await request(`/notifications/deliveries/${job._id}/retry`, {}, citizen)).status, 403); assert.equal((await request('/notifications/deliveries', undefined, citizen)).status, 403);
    assert.equal((await request(`/notifications/deliveries/${job._id}/retry`, {}, admin)).status, 200);
    await User.updateOne({ _id: citizenId }, { $set: { 'notificationChannels.email.enabled': false } }); await processNextExternalDelivery(); assert.equal((await NotificationDelivery.findById(job._id))!.state, 'CANCELLED'); assert.equal(sent, 6);
  } finally { unregister(); }
});


test('closure keeps real resolution context private and marking one owned notification read leaves all others untouched', async () => {
  const item = await assign(await create(true)); const child = await create(true, stranger);
  await Complaint.updateOne({ _id: child.id }, { $set: { parentComplaintId: item.id } });
  const notes = 'Road surface repaired, compacted and inspected for safe passage. '.repeat(6).trim();
  const completed = await request(`/complaints/${item.complaintId}/resolve`, command(item, { notes }), officer);
  assert.equal(completed.status, 200);
  const original = (await Notification.findOne({ userId: citizenId, type: 'RESOLVED', 'complaint.complaintId': item.complaintId }))!;
  assert.equal(original.complaint!.title, item.title); assert.equal(original.complaint!.status, 'RESOLVED');
  assert.equal(original.complaint!.officerName, 'Vikram Singh'); assert.equal(original.complaint!.resolvedByName, 'Vikram Singh');
  assert.equal(original.complaint!.departmentName, 'Roads & Infrastructure');
  assert.equal(original.complaint!.resolvedAt!.toISOString(), completed.data.complaint.resolvedAt);
  assert.equal(original.resolutionSummary, notes.slice(0, 240));
  const linked = (await Notification.findOne({ userId: strangerId, type: 'RESOLVED', 'complaint.complaintId': item.complaintId }))!;
  assert.equal(linked.path, `/citizen/complaints/${child.complaintId}`); assert.equal(linked.resolutionSummary, undefined);
  assert.equal((await request(`/complaints/${item.complaintId}`, undefined, stranger)).status, 404);
  const read = (id: string, cookie: string) => fetch(`${base}/notifications/${id}/read`, { method: 'PATCH', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' });
  const before = (await request('/notifications')).data;
  assert.equal(before.notifications.find((notice: any) => notice.id === original._id.toString()).resolutionSummary, notes.slice(0, 240));
  for (const cookie of [stranger, officer, admin]) assert.equal((await read(original._id.toString(), cookie)).status, 404);
  assert.equal((await read(original._id.toString(), citizen)).status, 200);
  const saved = (await Notification.findById(original._id))!; assert.ok(saved.readAt);
  assert.equal((await request('/notifications')).data.unread, before.unread - 1);
  assert.equal((await Notification.findById(linked._id))!.readAt, null);
  assert.equal((await read(original._id.toString(), citizen)).status, 200);
  assert.equal(+(await Notification.findById(original._id))!.readAt!, +saved.readAt!);
  assert.equal((await request(`/notifications?userId=${officerId}`)).status, 400);
});

test('a delivery outage leaves committed resolution retryable and outbox replay emits one notice per recipient', async () => {
  const item = await assign(await create(true)); const fields = command(item, { notes: 'Repair completed with a final on-site inspection.' });
  const unavailable = mock.method(Notification, 'findOneAndUpdate', async () => { throw new Error('Simulated notification storage outage'); });
  try {
    assert.equal((await request(`/complaints/${item.complaintId}/resolve`, fields, officer)).status, 200);
    assert.equal((await request(`/complaints/${item.complaintId}/resolve`, fields, officer)).status, 200);
    assert.equal(await noticeCount(item.complaintId, 'RESOLVED'), 0);
    const saved = (await Complaint.findById(item.id).select('+notificationOutbox'))!;
    assert.equal(saved.status, 'RESOLVED'); assert.equal(saved.resolvedByName, 'Vikram Singh');
    assert.equal(saved.notificationOutbox.filter(notice => notice.type === 'RESOLVED' && !notice.deliveredAt).length, 1);
  } finally { unavailable.mock.restore(); }
  await deliverNotices(Complaint, new mongoose.Types.ObjectId(item.id)); await deliverNotices(Complaint, new mongoose.Types.ObjectId(item.id));
  assert.equal(await noticeCount(item.complaintId, 'RESOLVED'), 4);
  assert.equal(await noticeCount(item.complaintId, 'RESOLVED', citizenId), 1);
  const final = (await Complaint.findById(item.id).select('+notificationOutbox'))!;
  assert.equal(final.events.filter(event => event.type === 'RESOLVED').length, 1);
  assert.ok(final.notificationOutbox.find(notice => notice.type === 'RESOLVED')!.deliveredAt);
});
