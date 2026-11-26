import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
process.env.NODE_ENV = 'test'; process.env.DEMO_MODE = 'true'; process.env.JWT_SECRET = 'shinrai-connected-integration-tests-secret';
const { createApp } = await import('../dist/app.js'); const { config } = await import('../dist/config.js');
const { seedDemoData } = await import('../dist/services/seed.js'); const { seedShowcase } = await import('../dist/services/demoData.js');
const { Complaint, Counter } = await import('../dist/models/complaint.js'); const { Notification } = await import('../dist/models/notification.js'); const { Incident } = await import('../dist/models/incident.js');
const { Department, Officer, User, SlaRule } = await import('../dist/models/index.js'); const { complaintNotices, deliverNotices, escalateOverdue } = await import('../dist/services/notifications.js');
const { processNextVideo } = await import('../dist/services/cctv.js');
let db: MongoMemoryServer; let server: Server; let ai: ChildProcess; let base: string; let admin: string; let citizen: string; let other: string; let officer: string;
async function request(url: string, body?: unknown, cookie = admin, method?: string) { const form = body instanceof FormData; const response = await fetch(`${base}${url}`, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { Cookie: cookie || '', ...(!form && body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: form ? body : JSON.stringify(body) } : {}) }); const data = await response.json(); return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] }; }
async function create(cookie = citizen) { const response = await request('/complaints', { clientRequestId: randomUUID(), title: 'Connected test pothole', description: 'A large pothole in the test road needs inspection and repair.', location: { label: 'Private household landmark', latitude: 28.408923, longitude: 77.317841, source: 'MANUAL' } }, cookie); assert.equal(response.status, 201); return response.data.complaint; }
before(async () => {
  const probe = createServer(); await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve)); const port = (probe.address() as any).port; await new Promise<void>(resolve => probe.close(() => resolve()));
  config.aiServiceUrl = `http://127.0.0.1:${port}`; ai = spawn('python', ['-m','uvicorn','app.main:app','--app-dir',path.resolve('ai-service'),'--host','127.0.0.1','--port',String(port)], { windowsHide: true, stdio: 'ignore' });
  let ready = false; for (let i = 0; i < 150 && !ready; i++) { try { ready = (await fetch(`${config.aiServiceUrl}/health`)).ok; } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 100)); } assert.ok(ready);
  config.uploadDir = await mkdtemp(path.resolve('.data/connected-test-')); db = await MongoMemoryServer.create({ binary: { version: '8.0.13', downloadDir: path.resolve('.cache/mongodb') } }); await mongoose.connect(db.getUri('shinrai_connected_test'));
  await seedDemoData(); await Promise.all([Complaint.init(), Counter.init(), Notification.init(), Incident.init()]); server = createApp().listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${(server.address() as any).port}/api`;
  admin = (await request('/auth/login', { email: 'admin@shinrai.demo', password: config.demoPassword }, '')).cookie!;
  citizen = (await request('/auth/login', { email: 'citizen@shinrai.demo', password: config.demoPassword }, '')).cookie!;
  officer = (await request('/auth/login', { email: 'officer@shinrai.demo', password: config.demoPassword }, '')).cookie!;
  other = (await request('/auth/register', { name: 'Connected Citizen', email: 'connected-test@example.com', password: 'ConnectedPass42' }, '')).cookie!;
});
after(async () => { if (server) await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }); await mongoose.disconnect(); if (db) await db.stop(); if (ai && ai.exitCode === null) ai.kill(); });

test('durable notifications deliver once, remain private and preserve read state after retry', async () => {
  const report = await create(); await Promise.all([deliverNotices(Complaint), deliverNotices(Complaint)]);
  const first = await request('/notifications', undefined, citizen); assert.equal(first.status, 200); const message = first.data.notifications.find((item: any) => item.title.includes(report.complaintId)); assert.ok(message);
  assert.equal(first.data.notifications.filter((item: any) => item.title.includes(report.complaintId)).length, 1);
  assert.equal((await request(`/notifications/${message.id}/read`, {}, other, 'PATCH')).status, 404);
  assert.equal((await request(`/notifications/${message.id}/read`, {}, citizen, 'PATCH')).status, 200);
  const readAt = (await Notification.findById(message.id))!.readAt;
  await Complaint.updateOne({ complaintId: report.complaintId }, { $set: { 'notificationOutbox.0.deliveredAt': null } }); await deliverNotices(Complaint);
  assert.equal(await Notification.countDocuments({ _id: message.id }), 1); assert.equal(+(await Notification.findById(message.id))!.readAt!, +readAt!);
  assert.equal((await request('/notifications', undefined, '')).status, 401); assert.equal((await request('/notifications?page=-1')).status, 400);
});

test('SLA escalation is once per deadline, excludes linked/closed issues and recovers delivery', async () => {
  const root = await create(); const linked = await create(other); const closed = await create(); const deadline = new Date(Date.now() - 3600000);
  await Complaint.updateMany({ complaintId: { $in: [root.complaintId, linked.complaintId, closed.complaintId] } }, { $set: { slaDeadline: deadline } });
  await Complaint.updateOne({ complaintId: linked.complaintId }, { $set: { parentComplaintId: root.id } }); await Complaint.updateOne({ complaintId: closed.complaintId }, { $set: { status: 'RESOLVED' } });
  await Promise.all([escalateOverdue(), escalateOverdue(), escalateOverdue()]); await deliverNotices(Complaint);
  const saved = (await Complaint.findById(root.id))!; assert.ok(saved.slaBreachedAt); assert.equal(saved.events.filter((event: any) => event.type === 'SLA_BREACHED').length, 1);
  assert.equal((await Complaint.findById(linked.id))!.slaBreachedAt, null); assert.equal((await Complaint.findById(closed.id))!.slaBreachedAt, null);
  const own = (await request('/notifications', undefined, other)).data.notifications; assert.ok(own.some((item: any) => item.type === 'SLA_BREACHED' && item.path.endsWith(linked.complaintId)));
  await Complaint.updateOne({ _id: root.id }, { $set: { slaDeadline: new Date(Date.now() - 1800000) } }); await escalateOverdue(); assert.equal((await Complaint.findById(root.id))!.events.filter((event: any) => event.type === 'SLA_BREACHED').length, 2);
  const legacy = await create(); await Complaint.updateOne({ _id: legacy.id }, { $set: { slaDeadline: new Date(Date.now() - 3600000) }, $unset: { workVersion: 1 } });
  await Promise.all([escalateOverdue(), escalateOverdue()]); await escalateOverdue();
  assert.equal((await Complaint.findById(legacy.id))!.events.filter((event: any) => event.type === 'SLA_BREACHED').length, 1);

});

test('map uses filtered root records and redacts other citizens precise location and private fields', async () => {
  const report = await create(); const map = (await request('/map/issues', undefined, other)).data; const summary = map.issues.find((item: any) => item.id === report.complaintId); assert.ok(summary);
  assert.equal(summary.latitude, 28.41); assert.equal(summary.longitude, 77.32); assert.equal(summary.path, null); assert.equal(summary.label, 'Approximate community area');
  for (const key of ['title','description','citizenId','media','events']) assert.equal(summary[key], undefined);
  const privileged = (await request('/map/issues')).data.issues.find((item: any) => item.id === report.complaintId); assert.equal(privileged.latitude, 28.408923); assert.ok(privileged.path.startsWith('/admin/'));
  assert.equal((await request('/map/issues?from=2026-02-31')).status, 400); assert.equal((await request('/map/issues?status=OPEN')).data.issues.some((item: any) => item.status === 'RESOLVED'), false);
  assert.equal((await request('/map/issues', undefined, '')).status, 401); assert.ok(map.zones.reduce((sum: number, zone: any) => sum + zone.count, 0) <= map.shown);
});

function metadata(moving = true) { return { clientRequestId: randomUUID(), cameraId: 'TEST-CAM', recordedAt: new Date().toISOString(), location: { label: 'Video test site', latitude: 28.4, longitude: 77.3 }, duration: 3,
  frames: Array.from({ length: 7 }, (_, index) => ({ time: index * .5, pixels: Buffer.from(Array.from({ length: 576 }, (_, pixel) => moving && index >= 3 && pixel < 240 ? 255 : 0)).toString('base64') })) }; }
async function videoUpload(data = metadata(), cookie = admin) { const form = new FormData(); form.set('metadata', JSON.stringify(data)); const fixture = Buffer.concat([Buffer.from([26,69,223,163]), Buffer.from('webm-signature-format-fixture')]); form.set('video', new Blob([fixture], { type: 'video/webm' }), 'test.webm'); return request('/cctv/analyze', form, cookie); }
test('video upload validates metadata and role, is idempotent, and stores private footage', async () => {
  const data = metadata(); assert.equal((await videoUpload(data, citizen)).status, 403); const first = await videoUpload(data); assert.equal(first.status, 201);
  const repeat = await videoUpload(data); assert.equal(repeat.status, 200); assert.equal(repeat.data.incident.id, first.data.incident.id);
  assert.equal((await videoUpload({ ...data, cameraId: 'CHANGED' })).status, 409);
  assert.equal((await videoUpload({ ...metadata(), duration: 61 })).status, 400);
  assert.equal((await request(`/cctv/incidents/${first.data.incident.id}`, undefined, officer)).status, 403);
  const media = await fetch(`${base}/cctv/incidents/${first.data.incident.id}/video`, { headers: { Cookie: admin, Range: 'bytes=0-3' } }); assert.equal(media.status, 206);
  for (const field of ['frames','requestHash','createdBy','commands','notificationOutbox']) assert.equal(first.data.incident[field], undefined);
});

test('real Python screens different frame content; failure retains video and retry recovers', async () => {
  while (await processNextVideo()) {};
  const original = config.aiServiceUrl; const uploaded = (await videoUpload()).data.incident; config.aiServiceUrl = 'http://127.0.0.1:1'; await processNextVideo(); config.aiServiceUrl = original;
  assert.equal((await Incident.findById(uploaded.id))!.state, 'FAILED'); assert.equal((await request(`/cctv/incidents/${uploaded.id}/retry`, {})).status, 200); await processNextVideo();
  const result = (await Incident.findById(uploaded.id))!; assert.equal(result.state, 'COMPLETE'); assert.ok(result.result.events.length); assert.equal(result.result.trainedModel, false);
  const staticVideo = (await videoUpload(metadata(false))).data.incident; await processNextVideo(); assert.deepEqual((await Incident.findById(staticVideo.id))!.result.events, []);
});

test('incident review and alerts use role checks, version conflicts and idempotent in-app delivery', async () => {
  const uploaded = (await videoUpload()).data.incident; await processNextVideo();
  const fields = { requestId: randomUUID(), expectedVersion: 0, action: 'ALERT', notes: 'Alert only after a person reviews this video.' };
  assert.equal((await request(`/cctv/incidents/${uploaded.id}/action`, fields)).status, 409);
  const confirm = { ...fields, requestId: randomUUID(), action: 'CONFIRM' }; const attempts = await Promise.all([request(`/cctv/incidents/${uploaded.id}/action`, confirm), request(`/cctv/incidents/${uploaded.id}/action`, confirm)]); assert.ok(attempts.every(value => value.status === 200));
  assert.equal((await request(`/cctv/incidents/${uploaded.id}/action`, { ...confirm, requestId: randomUUID(), action: 'DISMISS' })).status, 409);
  const alert = { ...fields, expectedVersion: 1 }; assert.equal((await request(`/cctv/incidents/${uploaded.id}/action`, alert)).status, 200); assert.equal((await request(`/cctv/incidents/${uploaded.id}/action`, alert)).status, 200);
  await deliverNotices(Incident); await deliverNotices(Incident); assert.equal(await Notification.countDocuments({ key: `incident-alert:${uploaded.id}` }), 1);
  const saved = (await Incident.findById(uploaded.id))!; assert.ok(saved.alertAt); assert.equal(saved.alertNotes, alert.notes); assert.ok(saved.alertByName);
});

test('only admins provision officers; account creation, department changes and active-work protection persist', async () => {
  const departments = await Department.find(); const fields = { name: 'Connected Field Officer', email: 'provision-test@example.com', password: 'ProvisionFieldPass42', departmentId: departments[0]!._id.toString() };
  assert.equal((await request('/officers', fields, citizen)).status, 403);
  assert.equal((await request('/admin/team', undefined, officer)).status, 403);
  assert.equal((await request('/officers', { ...fields, email: 'reserved@shinrai.demo' })).status, 400);
  const created = await request('/officers', fields); assert.equal(created.status, 201);
  assert.equal((await request('/officers', fields)).status, 409);
  const signedIn = await request('/auth/login', { email: fields.email, password: fields.password }, ''); assert.equal(signedIn.status, 200);
  assert.equal((await request('/auth/me', undefined, signedIn.cookie!)).data.user.role, 'OFFICER');
  const list = (await request('/admin/team')).data.officers; const profile = list.find((item: any) => item.id === created.data.id); assert.ok(profile); assert.equal(profile.user.passwordHash, undefined);
  const change = { departmentId: departments[1]!._id.toString(), active: false, expectedUpdatedAt: profile.updatedAt };
  assert.equal((await request(`/officers/${profile.id}`, change, admin, 'PATCH')).status, 200);
  assert.equal((await request(`/officers/${profile.id}`, change, admin, 'PATCH')).status, 409);
  assert.equal((await request('/officer/summary', undefined, signedIn.cookie!)).status, 403);
  const refreshed = await Officer.findById(profile.id); const activate = { ...change, active: true, expectedUpdatedAt: refreshed!.updatedAt.toISOString() };
  assert.equal((await request(`/officers/${profile.id}`, activate, admin, 'PATCH')).status, 200);
  const report = await create(); await Complaint.updateOne({ _id: report.id }, { $set: { officerId: profile.id, status: 'ASSIGNED' } });
  const busy = await Officer.findById(profile.id);
  assert.equal((await request(`/officers/${profile.id}`, { ...change, expectedUpdatedAt: busy!.updatedAt.toISOString() }, admin, 'PATCH')).status, 409);
  assert.equal((await Officer.findById(profile.id))!.active, true);
});

test('showcase adds 30 labelled records with varied stages and evidence without overwriting existing work', async () => {
  const existing = await create(other); const before = await Complaint.findById(existing.id).lean();
  const first: any = await seedShowcase(); assert.equal(first.total, 30); assert.equal(first.created, 30);
  const snapshot = await Complaint.find({ demoKey: { $exists: true } }).sort({ demoKey: 1 }).lean();
  const second: any = await seedShowcase(); assert.equal(second.created, 0); assert.deepEqual(await Complaint.find({ demoKey: { $exists: true } }).sort({ demoKey: 1 }).lean(), snapshot);
  assert.deepEqual(await Complaint.findById(existing.id).lean(), before); assert.equal(snapshot.filter(item => item.parentComplaintId).length, 3);
  assert.ok(snapshot.some(item => item.status === 'RESOLVED' && item.resolutionReviews.length)); assert.ok(snapshot.some(item => item.status === 'VERIFICATION_PENDING'));
  assert.ok(snapshot.some(item => item.workEvidence.some((file: any) => file.originalName.startsWith('illustrated-demo'))));
  assert.ok((await request('/map/issues?demo=true')).data.issues.every((item: any) => item.isDemo));
});

async function nodeCommand(script: string, env: Record<string, string>) {
  return new Promise<{ code: number | null; output: string }>((resolve, reject) => {
    const process = spawn('node', [script], { windowsHide: true, env: { ...globalThis.process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = ''; process.stdout.on('data', chunk => { output += chunk; }); process.stderr.on('data', chunk => { output += chunk; });
    process.on('error', reject); process.on('close', code => resolve({ code, output }));
  });
}

test('fresh non-demo configuration and administrator bootstrap work without shared accounts', async () => {
  await mongoose.disconnect(); const uri = db.getUri('shinrai_clean_deployment'); await mongoose.connect(uri);
  const { seedConfiguration } = await import('../dist/services/seed.js'); config.demoMode = false;
  await seedConfiguration(); assert.equal(await User.countDocuments(), 0); assert.equal(await Department.countDocuments(), 8); assert.equal(await SlaRule.countDocuments(), 3);
  const rules = await SlaRule.find().sort({ priority: 1 }).lean(); const departments = await Department.find().sort({ code: 1 }).lean();
  await seedConfiguration(); assert.deepEqual(await SlaRule.find().sort({ priority: 1 }).lean(), rules); assert.deepEqual(await Department.find().sort({ code: 1 }).lean(), departments);
  const env = { NODE_ENV: 'production', DEMO_MODE: 'false', MONGODB_URI: uri, JWT_SECRET: 'isolated-production-test-secret-only-123456', FRONTEND_ORIGIN: 'https://shinrai.example.test', ADMIN_NAME: 'Deployment Test Admin', ADMIN_EMAIL: 'deployment-admin@example.com', ADMIN_PASSWORD: 'DeploymentTestPass42' };
  const created = await nodeCommand('backend/dist/admin-create.js', env); assert.equal(created.code, 0, created.output);
  const user = await User.findOne({ email: env.ADMIN_EMAIL }); assert.equal(user!.role, 'ADMIN'); assert.equal(user!.isDemo, false); assert.equal(await User.countDocuments({ isDemo: true }), 0);
  assert.equal((await nodeCommand('backend/dist/admin-create.js', env)).code, 1); assert.equal(await User.countDocuments(), 1);
  const invalid = await nodeCommand('backend/dist/config.js', { ...env, FRONTEND_ORIGIN: 'https://shinrai.example.test/path' }); assert.equal(invalid.code, 1); assert.match(invalid.output, /exact HTTPS origin/);
  assert.equal((await nodeCommand('backend/dist/config.js', { ...env, JWT_SECRET: '' })).code, 1);
  config.demoMode = true;
});
