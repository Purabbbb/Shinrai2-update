import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import type { Server } from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
process.env.NODE_ENV = 'test'; process.env.DEMO_MODE = 'true'; process.env.JWT_SECRET = 'shinrai-admin-integration-secret-not-for-production';
const { createApp } = await import('../dist/app.js');
const { config } = await import('../dist/config.js');
const { seedDemoData } = await import('../dist/services/seed.js');
const { Complaint, Counter } = await import('../dist/models/complaint.js');
const { Department, Officer, User, SlaRule } = await import('../dist/models/index.js');
const { analyticsOverview, indiaDay } = await import('../dist/services/analytics.js');
let db: MongoMemoryServer; let server: Server; let base: string; let uri: string;
let admin: string; let officer: string; let citizen: string; let other: string; let officerId: string; let roadsId: string;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
async function request(url: string, body?: unknown, cookie = admin) {
  const form = body instanceof FormData;
  const response = await fetch(`${base}${url}`, { method: body === undefined ? 'GET' : 'POST', headers: { Cookie: cookie || '', ...(!form && body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: form ? body : JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function start() { server = createApp().listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`; }
async function stop() { if (server) await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }); }
function command(complaint: any, values: Record<string, unknown>) { return { requestId: randomUUID(), expectedVersion: complaint.workVersion, ...values }; }
async function create(cookie = citizen, title = 'Pothole at the administrator test site') {
  const result = await request('/complaints', { clientRequestId: randomUUID(), title, description: 'A pothole makes passage difficult for residents and vehicles at this test location.', location: { label: 'Administrator workflow test site', latitude: 28.4, longitude: 77.3, source: 'MANUAL' } }, cookie);
  assert.equal(result.status, 201);
  const id = result.data.complaint.complaintId;
  await Complaint.updateOne({ complaintId: id }, { $set: { status: 'AI_ANALYZED', analysisState: 'COMPLETE', category: 'Pothole', departmentId: roadsId, departmentName: 'Roads & Infrastructure', analyzedAt: new Date(), urgencyLevel: 'MEDIUM', urgencyScore: .5, slaDeadline: new Date(Date.now() + 86400000) } });
  return (await request(`/complaints/${id}`)).data.complaint;
}
async function action(complaint: any, suffix: string, values: Record<string, unknown>, cookie = admin) {
  const result = await request(`/complaints/${complaint.complaintId}/${suffix}`, command(complaint, values), cookie);
  assert.equal(result.status, 200, JSON.stringify(result.data)); return result.data.complaint;
}
async function upload(complaint: any, stage: string) {
  const form = new FormData(); form.set('requestId', randomUUID()); form.set('expectedVersion', String(complaint.workVersion)); form.set('stage', stage); form.set('image', new Blob([png], { type: 'image/png' }), `${stage.toLowerCase()}.png`);
  const result = await request(`/complaints/${complaint.complaintId}/work-evidence`, form, officer); assert.equal(result.status, 200, JSON.stringify(result.data)); return result.data.complaint;
}
async function pending() {
  let complaint = await action(await create(), 'assign', { officerId });
  complaint = await action(complaint, 'work', { action: 'ACCEPT' }, officer);
  complaint = await upload(complaint, 'BEFORE'); complaint = await action(complaint, 'work', { action: 'START' }, officer); complaint = await upload(complaint, 'AFTER');
  return action(complaint, 'work', { action: 'SUBMIT_RESOLUTION', notes: 'The test repair has been completed and evidence is ready for review.' }, officer);
}
before(async () => {
  config.uploadDir = await mkdtemp(path.resolve('.data/admin-test-'));
  db = await MongoMemoryServer.create({ binary: { version: '8.0.13', downloadDir: path.resolve('.cache/mongodb') } }); uri = db.getUri('shinrai_admin_test');
  await mongoose.connect(uri); await seedDemoData(); await Promise.all([Complaint.init(), Counter.init()]);
  roadsId = (await Department.findOne({ code: 'ROADS' }))!._id.toString();
  officerId = (await Officer.findOne({ userId: (await User.findOne({ email: 'officer@shinrai.demo' }))!._id }))!._id.toString();
  await start();
  const login = async (email: string) => (await request('/auth/login', { email, password: config.demoPassword }, '')).cookie!;
  admin = await login('admin@shinrai.demo'); officer = await login('officer@shinrai.demo'); citizen = await login('citizen@shinrai.demo');
  other = (await request('/auth/register', { name: 'Linked Report Citizen', email: 'linked-admin@example.com', password: 'LinkedCitizen42' }, '')).cookie!;
});
after(async () => { await stop(); await mongoose.disconnect(); if (db) await db.stop(); });

test('admin reads are protected, empty metrics are honest, and invalid filters are rejected', async () => {
  for (const url of ['/admin/complaints', '/analytics/overview', '/admin/config']) {
    assert.equal((await request(url, undefined, '')).status, 401);
    for (const cookie of [citizen, officer]) assert.equal((await request(url, undefined, cookie)).status, 403);
  }
  const data = (await request('/analytics/overview')).data;
  assert.equal(data.stats.total, 0); assert.equal(data.stats.slaCompliance, null); assert.equal(data.stats.averageResolutionHours, null); assert.equal(data.trend.length, 30);
  assert.ok(data.trend.every((row: any) => row.submitted === 0 && row.resolved === 0));
  for (const query of ['from=2026-02-30', 'from=2026-09-26&to=2026-09-25', 'status=FORGED', 'department=invalid', 'page=0']) assert.equal((await request(`/admin/complaints?${query}`)).status, 400);
  assert.equal((await request('/admin/sla-rules', { priority: 'HIGH', hours: 6, expectedVersion: 0 }, officer)).status, 403);
});

test('verification is admin-only, idempotent, and closes linked citizen views and counts without copying status', async () => {
  const complaint = await pending(); const child = await create(other);
  await Complaint.updateOne({ complaintId: child.complaintId }, { $set: { parentComplaintId: complaint.id } });
  const review = command(complaint, { decision: 'VERIFY', notes: 'Both images and the completed repair have been inspected.' });
  for (const cookie of [officer, citizen, other]) assert.equal((await request(`/complaints/${complaint.complaintId}/review`, review, cookie)).status, 403);
  const before = (await request('/analytics/overview')).data.stats;
  const responses = await Promise.all(Array.from({ length: 3 }, () => request(`/complaints/${complaint.complaintId}/review`, review)));
  assert.ok(responses.every(result => result.status === 200)); const closed = responses[0].data.complaint;
  assert.equal(closed.status, 'RESOLVED'); assert.ok(closed.resolvedAt); assert.equal(closed.resolutionReviews.length, 1);
  assert.equal(closed.events.filter((event: any) => event.type === 'RESOLVED').length, 1);
  assert.equal((await request(`/complaints/${complaint.complaintId}/review`, { ...review, decision: 'REJECT' })).status, 409);
  assert.equal((await request(`/complaints/${child.complaintId}`, undefined, other)).data.complaint.status, 'RESOLVED');
  assert.equal((await Complaint.findOne({ complaintId: child.complaintId }))!.status, 'AI_ANALYZED');
  assert.equal((await request('/citizen/summary', undefined, other)).data.stats.resolved, 1);
  assert.equal((await request('/complaints?status=RESOLVED', undefined, other)).data.total, 1);
  assert.equal((await request(`/complaints/${complaint.complaintId}`, undefined, other)).status, 404);
  assert.equal((await request('/officer/summary', undefined, officer)).data.stats.completed, 1);
  const afterStats = (await request('/analytics/overview')).data.stats;
  assert.equal(afterStats.total, before.total); assert.equal(afterStats.resolved, before.resolved + 1); assert.equal(afterStats.open, before.open - 1);
  const details = (await request(`/admin/complaints/${complaint.complaintId}`)).data;
  assert.equal(details.groupTotal, 2); assert.equal(details.citizen.email, 'citizen@shinrai.demo');
});

test('rejection returns work with a reason, retains the reviewed photos, and supports corrected resubmission', async () => {
  let complaint = await pending(); const previous = complaint.workEvidence.map((file: any) => file.url);
  complaint = await action(complaint, 'review', { decision: 'REJECT', notes: 'The finished surface is uneven. Correct it and submit a new after photo.' });
  assert.equal(complaint.status, 'IN_PROGRESS'); assert.equal(complaint.resolution, null); assert.equal(complaint.resolvedAt, null);
  assert.equal(complaint.workEvidence.length, 1); assert.equal(complaint.resolutionReviews[0].decision, 'REJECTED');
  assert.equal((await request(`/complaints/${complaint.complaintId}/work`, command(complaint, { action: 'SUBMIT_RESOLUTION', notes: 'Trying to resubmit without replacing the after photo.' }), officer)).status, 400);
  complaint = await upload(complaint, 'BEFORE'); complaint = await upload(complaint, 'AFTER');
  for (const url of previous) {
    const response = await fetch(`${base.replace(/\/api$/, '')}${url}`, { headers: { Cookie: citizen } }); assert.equal(response.status, 200); assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
    assert.equal((await fetch(`${base.replace(/\/api$/, '')}${url}`, { headers: { Cookie: other } })).status, 404);
  }
  complaint = await action(complaint, 'work', { action: 'SUBMIT_RESOLUTION', notes: 'The uneven surface has been levelled and a new after photo is attached.' }, officer);
  complaint = await action(complaint, 'review', { decision: 'VERIFY', notes: 'The corrected repair is satisfactory and has been verified.' });
  assert.deepEqual(complaint.resolutionReviews.map((review: any) => review.decision), ['REJECTED', 'VERIFIED']);
  await stop(); await mongoose.disconnect(); await mongoose.connect(uri); await start();
  assert.deepEqual((await request(`/complaints/${complaint.complaintId}`)).data.complaint, complaint);
});

test('competing review decisions have one winner and incomplete evidence cannot be verified', async () => {
  const complaint = await pending();
  const results = await Promise.all(['VERIFY', 'REJECT'].map(decision => request(`/complaints/${complaint.complaintId}/review`, command(complaint, { decision, notes: 'Concurrent decision with a sufficient audit explanation.' }))));
  assert.equal(results.filter(result => result.status === 200).length, 1); assert.equal(results.filter(result => result.status === 409).length, 1);
  const invalid = await pending(); await Complaint.updateOne({ complaintId: invalid.complaintId }, { $pull: { workEvidence: { stage: 'AFTER' } } });
  assert.equal((await request(`/complaints/${invalid.complaintId}/review`, command(invalid, { decision: 'VERIFY', notes: 'Attempting verification without the required after evidence.' }))).status, 409);
  assert.equal((await request(`/complaints/${invalid.complaintId}/review`, command(invalid, { decision: 'REJECT', notes: 'The after image is missing. Upload a replacement.' }))).status, 200);
  const fresh = await create(); assert.equal((await request(`/complaints/${fresh.complaintId}/review`, command(fresh, { decision: 'VERIFY', notes: 'Cannot skip the officer resolution workflow.' }))).status, 409);
});

test('priority, department and escalation edits are audited and respect accepted work', async () => {
  let complaint = await action(await create(), 'assign', { officerId });
  const sanitation = (await Department.findOne({ code: 'SANITATION' }))!._id.toString();
  complaint = await action(complaint, 'admin-update', { action: 'DEPARTMENT', departmentId: sanitation, reason: 'The reported condition belongs to the sanitation team.' });
  assert.equal(complaint.officerId, null); assert.equal(complaint.status, 'AI_ANALYZED'); assert.equal(complaint.departmentName, 'Sanitation');
  assert.equal((await request(`/complaints/${complaint.complaintId}`, undefined, officer)).status, 404);
  complaint = await action(complaint, 'admin-update', { action: 'PRIORITY', priority: 'HIGH', reason: 'The obstruction presents an immediate safety concern.' });
  assert.equal(complaint.urgencyLevel, 'HIGH'); assert.equal(complaint.priorityOverride.level, 'HIGH'); assert.equal(complaint.urgencyScore, .5);
  assert.equal(+new Date(complaint.slaDeadline), +new Date(complaint.createdAt) + 4 * 3600000);
  complaint = await action(complaint, 'admin-update', { action: 'ESCALATE', reason: 'Supervisor attention is needed for this reported hazard.' });
  assert.ok(complaint.escalation.at); assert.equal((await request(`/admin/complaints?escalated=true&search=${complaint.complaintId}`)).data.total, 1);
  const accepted = await action(await action(await create(), 'assign', { officerId }), 'work', { action: 'ACCEPT' }, officer);
  assert.equal((await request(`/complaints/${accepted.complaintId}/admin-update`, command(accepted, { action: 'DEPARTMENT', departmentId: sanitation, reason: 'Attempted change after officer acceptance.' }))).status, 409);
  assert.equal((await request(`/complaints/${accepted.complaintId}/admin-update`, command(accepted, { action: 'STATUS', status: 'RESOLVED', reason: 'Attempted direct closure.' }))).status, 400);
});

test('SLA configuration is version checked and keeps existing deadlines', async () => {
  const complaint = await create(); const deadline = complaint.slaDeadline;
  const body = { priority: 'HIGH', hours: 6, expectedVersion: 0 };
  assert.equal((await request('/admin/sla-rules', body)).status, 200); assert.equal((await request('/admin/sla-rules', body)).status, 200);
  assert.equal((await request('/admin/sla-rules', { ...body, hours: 7 })).status, 409);
  assert.equal((await request('/admin/sla-rules', { ...body, hours: 0, expectedVersion: 1 })).status, 400);
  assert.equal((await request(`/complaints/${complaint.complaintId}`)).data.complaint.slaDeadline, deadline);
  const changed = await action(complaint, 'admin-update', { action: 'PRIORITY', priority: 'HIGH', reason: 'Apply the new priority rule to this specific issue.' });
  assert.equal(+new Date(changed.slaDeadline), +new Date(changed.createdAt) + 6 * 3600000);
});

test('analytics arithmetic, duplicate exclusion, IST date filters and SLA sorting agree with saved data', async () => {
  assert.equal(mongoose.connection.name, 'shinrai_admin_test'); await Complaint.deleteMany({});
  const now = new Date(); const hour = 3600000;
  const records = [];
  for (const [hours, status, deadlineHours, priority, score] of [[10, 'RESOLVED', 24, 'LOW', .1], [30, 'RESOLVED', 24, 'MEDIUM', .6], [40, 'AI_ANALYZED', 24, 'HIGH', .2], [5, 'AI_ANALYZED', null, 'LOW', .9]] as const) {
    const item = await create(citizen, `Analytics fixture ${records.length} pothole`); records.push(item);
    await Complaint.collection.updateOne({ complaintId: item.complaintId }, { $set: { createdAt: new Date(+now - hours * hour), status,
      resolvedAt: status === 'RESOLVED' ? now : null, slaDeadline: deadlineHours ? new Date(+now - hours * hour + deadlineHours * hour) : null, urgencyLevel: priority, urgencyScore: score } });
  }
  const linked = await create(other); await Complaint.updateOne({ complaintId: linked.complaintId }, { $set: { parentComplaintId: records[1].id } });
  const result = await analyticsOverview(7, now);
  assert.equal(result.stats.total, 4); assert.equal(result.stats.open, 2); assert.equal(result.stats.resolved, 2);
  assert.equal(result.stats.averageResolutionHours, 20); assert.equal(result.stats.slaCompliance, 50); assert.equal(result.stats.slaEligible, 2);
  assert.equal(result.stats.breached, 1); assert.equal(result.stats.missingDeadline, 1); assert.equal(result.stats.highPriority, 1);
  assert.equal(result.categories.reduce((sum: number, row: any) => sum + row.count, 0), 4);
  assert.equal(result.trend.reduce((sum: number, row: any) => sum + row.resolved, 0), 2);
  assert.equal((await request('/admin/complaints?scope=all')).data.total, 5);
  assert.equal((await request('/admin/complaints?status=OPEN&scope=all')).data.total, 2);
  assert.equal((await request('/admin/complaints?status=OPEN&sla=breached')).data.total, 1);
  assert.equal((await request('/admin/complaints?status=OPEN&priority=HIGH')).data.total, result.stats.highPriority);
  assert.equal((await request('/admin/complaints?sla=breached')).data.complaints[0].id, records[2].id);
  assert.equal((await request('/admin/complaints?sort=priority')).data.complaints[0].id, records[2].id);
  assert.equal((await request('/admin/complaints?sort=sla')).data.complaints[0].id, records[2].id);
  assert.equal((await request('/admin/complaints?search=.*')).data.total, 0);
  const day = indiaDay(now);
  await Complaint.collection.updateOne({ complaintId: records[3].complaintId }, { $set: { createdAt: new Date(`${day}T00:05:00+05:30`) } });
  assert.ok((await request(`/admin/complaints?from=${day}&to=${day}`)).data.complaints.some((row: any) => row.id === records[3].id));
});
