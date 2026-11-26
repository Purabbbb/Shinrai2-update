import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Server } from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

process.env.NODE_ENV = 'test'; process.env.DEMO_MODE = 'true'; process.env.JWT_SECRET = 'shinrai-work-integration-secret-not-for-production';
const { createApp } = await import('../dist/app.js');
const { config } = await import('../dist/config.js');
const { seedDemoData } = await import('../dist/services/seed.js');
const { Complaint, Counter } = await import('../dist/models/complaint.js');
const { Department, Officer, User } = await import('../dist/models/index.js');
let db: MongoMemoryServer; let server: Server; let base: string; let uri: string;
let citizen: string; let admin: string; let officer: string; let alternate: string; let stranger: string;
let roadsId: string; let firstOfficer: string; let secondOfficer: string; let sanitationOfficer: string;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
async function request(url: string, body?: unknown, cookie = citizen) {
  const form = body instanceof FormData;
  const response = await fetch(`${base}${url}`, { method: body === undefined ? 'GET' : 'POST', headers: { Cookie: cookie || '', ...(!form && body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: form ? body : JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function start() { server = createApp().listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`; }
async function stop() { if (server) await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }); }
async function create(ready = true) {
  const response = await request('/complaints', { clientRequestId: randomUUID(), title: 'Pothole at the field test entrance', description: 'A deep pothole at the field test entrance makes passage difficult for bicycles and vehicles.',
    location: { label: 'Field workflow test location', latitude: 28.4, longitude: 77.3, source: 'MANUAL' } });
  assert.equal(response.status, 201);
  const id = response.data.complaint.complaintId;
  // Inference is covered by intelligence.test.ts; these fixtures isolate the field workflow.
  if (ready) await Complaint.updateOne({ complaintId: id }, { $set: { status: 'AI_ANALYZED', analysisState: 'COMPLETE', category: 'Pothole', departmentId: roadsId,
    departmentName: 'Roads & Infrastructure', analyzedAt: new Date(), urgencyLevel: 'HIGH', urgencyScore: .8, slaDeadline: new Date(Date.now() + 3600000) } });
  return (await request(`/complaints/${id}`)).data.complaint;
}
function command(complaint: any, rest: Record<string, unknown> = {}) { return { requestId: randomUUID(), expectedVersion: complaint.workVersion, ...rest }; }
async function assign(complaint: any, id = firstOfficer) {
  const response = await request(`/complaints/${complaint.complaintId}/assign`, command(complaint, { officerId: id }), admin);
  assert.equal(response.status, 200, JSON.stringify(response.data)); return response.data.complaint;
}
async function act(complaint: any, action: string, notes?: string, cookie = officer) {
  return request(`/complaints/${complaint.complaintId}/work`, command(complaint, { action, ...(notes ? { notes } : {}) }), cookie);
}
function photo(complaint: any, stage: string, requestId = randomUUID(), name = 'field-photo.png', contents = png) {
  const form = new FormData(); form.set('requestId', requestId); form.set('expectedVersion', String(complaint.workVersion)); form.set('stage', stage);
  form.set('image', new Blob([contents], { type: 'image/png' }), name); return form;
}
async function upload(complaint: any, stage: string) {
  const response = await request(`/complaints/${complaint.complaintId}/work-evidence`, photo(complaint, stage), officer);
  assert.equal(response.status, 200, JSON.stringify(response.data)); return response.data.complaint;
}

before(async () => {
  config.uploadDir = await mkdtemp(path.resolve('.data/work-test-'));
  db = await MongoMemoryServer.create({ binary: { version: '8.0.13', downloadDir: path.resolve('.cache/mongodb') } });
  uri = db.getUri('shinrai_work_test'); await mongoose.connect(uri); await seedDemoData(); await Promise.all([Complaint.init(), Counter.init()]);
  const roads = await Department.findOne({ code: 'ROADS' }); roadsId = roads!._id.toString();
  const original = await User.findOne({ email: 'officer@shinrai.demo' }).select('+passwordHash');
  firstOfficer = (await Officer.findOne({ userId: original!._id }))!._id.toString();
  const second = await User.create({ name: 'Second Road Officer', email: 'second-road@example.com', role: 'OFFICER', passwordHash: original!.passwordHash });
  secondOfficer = (await Officer.create({ userId: second._id, departmentId: roads!._id }))._id.toString();
  sanitationOfficer = (await Officer.findOne({ departmentId: (await Department.findOne({ code: 'SANITATION' }))!._id }))!._id.toString();
  await start();
  const login = async (email: string) => (await request('/auth/login', { email, password: config.demoPassword }, '')).cookie!;
  citizen = await login('citizen@shinrai.demo'); admin = await login('admin@shinrai.demo'); officer = await login('officer@shinrai.demo'); alternate = await login('second-road@example.com');
  stranger = (await request('/auth/register', { name: 'Unrelated Citizen', email: 'field-stranger@example.com', password: 'DifferentPass42' }, '')).cookie!;
});
after(async () => { await stop(); await mongoose.disconnect(); if (db) await db.stop(); });

test('assignment requires admin, completed analysis, an independent report and an active matching officer', async () => {
  const complaint = await create(); const body = command(complaint, { officerId: firstOfficer });
  for (const cookie of [citizen, officer, stranger]) assert.equal((await request(`/complaints/${complaint.complaintId}/assign`, body, cookie)).status, 403);
  assert.equal((await request(`/complaints/${complaint.complaintId}`, undefined, officer)).status, 404);
  assert.equal((await request(`/complaints/${complaint.complaintId}/assign`, command(complaint, { officerId: sanitationOfficer }), admin)).status, 400);
  await Officer.updateOne({ _id: firstOfficer }, { $set: { active: false } });
  assert.equal((await request(`/complaints/${complaint.complaintId}/assign`, body, admin)).status, 400);
  await Officer.updateOne({ _id: firstOfficer }, { $set: { active: true } });
  const pending = await create(false);
  assert.equal((await request(`/complaints/${pending.complaintId}/assign`, command(pending, { officerId: firstOfficer }), admin)).status, 409);
  const linked = await create(); await Complaint.updateOne({ complaintId: linked.complaintId }, { $set: { parentComplaintId: complaint.id } });
  assert.equal((await request(`/complaints/${linked.complaintId}/assign`, command(linked, { officerId: firstOfficer }), admin)).status, 409);
  const assigned = await assign(complaint); assert.equal(assigned.status, 'ASSIGNED'); assert.equal(assigned.officerName, 'Vikram Singh');
  assert.equal(assigned.slaDeadline, complaint.slaDeadline); assert.equal(assigned.workRequests, undefined);
  assert.equal((await request(`/complaints/${complaint.complaintId}`, undefined, officer)).status, 200);
  assert.equal((await request(`/complaints/${complaint.complaintId}`, undefined, alternate)).status, 404);
  assert.equal((await request(`/complaints/${complaint.complaintId}/analyze`, { refresh: true }, admin)).data.complaint.analysisState, 'COMPLETE');
});

test('department officers can claim an analyzed intake report', async () => {
  const complaint = await create();
  const intake = await request(`/officer/intake?search=${complaint.complaintId}`, undefined, officer);
  assert.equal(intake.status, 200);
  assert.equal(intake.data.reports[0].canClaim, true);
  const claimed = await request(`/officer/intake/${complaint.complaintId}/claim`, {
    requestId: randomUUID(), expectedVersion: intake.data.reports[0].workVersion,
  }, officer);
  assert.equal(claimed.status, 200, JSON.stringify(claimed.data));
  assert.equal(claimed.data.complaint.status, 'ASSIGNED');
  assert.equal(claimed.data.complaint.officerId, firstOfficer);
});

test('assignment retries are idempotent and stale or modified commands cannot overwrite a task', async () => {
  const complaint = await create(); const body = command(complaint, { officerId: firstOfficer });
  const responses = await Promise.all(Array.from({ length: 3 }, () => request(`/complaints/${complaint.complaintId}/assign`, body, admin)));
  assert.ok(responses.every(result => result.status === 200));
  const current = responses[0].data.complaint;
  assert.equal(current.workVersion, 1); assert.equal(current.events.filter((event: any) => event.type === 'ASSIGNED').length, 1);
  assert.equal((await request(`/complaints/${complaint.complaintId}/assign`, { ...body, officerId: secondOfficer }, admin)).status, 409);
  assert.equal((await request(`/complaints/${complaint.complaintId}/assign`, command(complaint, { officerId: secondOfficer }), admin)).status, 409);
});

test('reassignment and acceptance use one version check and revoke the previous officer access', async () => {
  let complaint = await assign(await create());
  const results = await Promise.all([
    request(`/complaints/${complaint.complaintId}/assign`, command(complaint, { officerId: secondOfficer }), admin),
    act(complaint, 'ACCEPT'),
  ]);
  assert.equal(results.filter(result => result.status === 200).length, 1);
  assert.equal(results.filter(result => result.status === 409 || result.status === 404).length, 1);
  complaint = (await request(`/complaints/${complaint.complaintId}`, undefined, admin)).data.complaint;
  if (complaint.officerId === secondOfficer) {
    assert.equal((await request(`/complaints/${complaint.complaintId}`, undefined, officer)).status, 404);
    complaint = (await act(complaint, 'ACCEPT', undefined, alternate)).data.complaint;
  }
  assert.equal(complaint.status, 'OFFICER_ACCEPTED');
  assert.equal((await request(`/complaints/${complaint.complaintId}/assign`, command(complaint, { officerId: sanitationOfficer }), admin)).status, 409);
});

test('ordered field work preserves private evidence and submits a resolution only for verification', async () => {
  let complaint = await assign(await create());
  assert.equal((await act(complaint, 'START')).status, 409);
  assert.equal((await act(complaint, 'RESOLVED')).status, 400);
  complaint = (await act(complaint, 'ACCEPT')).data.complaint;
  assert.equal((await act(complaint, 'START')).status, 400);
  assert.equal((await request(`/complaints/${complaint.complaintId}/work-evidence`, photo(complaint, 'AFTER'), officer)).status, 409);
  assert.equal((await request(`/complaints/${complaint.complaintId}/work-evidence`, photo(complaint, 'BEFORE', randomUUID(), 'bad.png', Buffer.from('invalid')), officer)).status, 400);
  complaint = await upload(complaint, 'BEFORE'); const beforeUrl = complaint.workEvidence[0].url;
  for (const [cookie, expected] of [[citizen, 200], [admin, 200], [officer, 200], [alternate, 404], [stranger, 404], ['', 401]] as const) {
    const response = await fetch(`${base.replace(/\/api$/, '')}${beforeUrl}`, { headers: { Cookie: cookie } }); assert.equal(response.status, expected);
    if (expected === 200) assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  }
  complaint = (await act(complaint, 'START')).data.complaint;
  assert.equal((await request(`/complaints/${complaint.complaintId}/work-evidence`, photo(complaint, 'BEFORE'), officer)).status, 409);
  complaint = (await act(complaint, 'NOTE', 'Work area secured and damaged material removed.')).data.complaint;
  assert.equal((await act(complaint, 'SUBMIT_RESOLUTION', 'The pothole has been repaired and the roadway is ready for use.')).status, 400);
  complaint = await upload(complaint, 'AFTER');
  assert.equal((await act(complaint, 'SUBMIT_RESOLUTION', 'Too short')).status, 400);
  const submit = command(complaint, { action: 'SUBMIT_RESOLUTION', notes: 'The pothole has been repaired and the roadway is ready for use.' });
  const responses = await Promise.all(Array.from({ length: 2 }, () => request(`/complaints/${complaint.complaintId}/work`, submit, officer)));
  assert.ok(responses.every(result => result.status === 200)); complaint = responses[0].data.complaint;
  assert.equal(complaint.status, 'VERIFICATION_PENDING'); assert.equal(complaint.resolvedAt, null); assert.equal(complaint.workEvidence.length, 2);
  assert.equal(complaint.events.filter((event: any) => event.type === 'RESOLUTION_SUBMITTED').length, 1);
  assert.equal(complaint.events.at(-1).type, 'VERIFICATION_PENDING');
  assert.equal((await act(complaint, 'NOTE', 'Attempt to edit after submission.')).status, 409);
  assert.equal((await act(complaint, 'ACCEPT', undefined, admin)).status, 403);
  const citizenView = (await request(`/complaints/${complaint.complaintId}`)).data.complaint;
  assert.equal(citizenView.resolution.notes, submit.notes); assert.ok(citizenView.events.some((event: any) => event.type === 'WORK_NOTE'));
  const stats = (await request('/officer/summary', undefined, officer)).data.stats;
  assert.equal(stats.completed, 0); assert.equal(stats.awaitingVerification, 1);
  await stop(); await mongoose.disconnect(); await mongoose.connect(uri); await start();
  assert.deepEqual((await request(`/complaints/${complaint.complaintId}`)).data.complaint, citizenView);
  const persisted = await fetch(`${base.replace(/\/api$/, '')}${beforeUrl}`, { headers: { Cookie: officer } }); assert.equal(persisted.status, 200); assert.deepEqual(Buffer.from(await persisted.arrayBuffer()), png);
});

test('concurrent evidence retries keep one file and replacement cleans up the previous file', async () => {
  let complaint = (await act(await assign(await create()), 'ACCEPT')).data.complaint;
  const beforeFiles = (await readdir(config.uploadDir)).length; const id = randomUUID();
  const results = await Promise.all(Array.from({ length: 3 }, () => request(`/complaints/${complaint.complaintId}/work-evidence`, photo(complaint, 'BEFORE', id), officer)));
  assert.ok(results.every(result => result.status === 200)); complaint = results[0].data.complaint;
  assert.equal((await readdir(config.uploadDir)).length, beforeFiles + 1);
  assert.equal(complaint.events.filter((event: any) => event.type === 'BEFORE_EVIDENCE_UPLOADED').length, 1);
  const previous = complaint.workEvidence[0].url;
  complaint = await upload(complaint, 'BEFORE'); assert.equal((await readdir(config.uploadDir)).length, beforeFiles + 1);
  assert.notEqual(complaint.workEvidence[0].url, previous);
  assert.equal((await fetch(`${base.replace(/\/api$/, '')}${previous}`, { headers: { Cookie: officer } })).status, 404);
});

test('task and assignment queues use actual counts, filters and officer ownership', async () => {
  const otherTask = await assign(await create(), secondOfficer);
  const tasks = (await request('/officer/tasks', undefined, officer)).data;
  assert.ok(tasks.complaints.every((item: any) => item.officerId === firstOfficer));
  assert.ok(!tasks.complaints.some((item: any) => item.id === otherTask.id));
  assert.equal((await request('/officer/tasks?search=.*', undefined, officer)).data.total, 0);
  assert.equal((await request('/officer/tasks?status=VERIFICATION_PENDING', undefined, officer)).data.total, 1);
  assert.equal((await request('/officer/tasks', undefined, citizen)).status, 403);
  assert.equal((await request('/admin/assignments', undefined, officer)).status, 403);
  const queue = (await request('/admin/assignments?view=assigned', undefined, admin)).data;
  assert.ok(queue.complaints.every((item: any) => ['ASSIGNED', 'OFFICER_ACCEPTED', 'IN_PROGRESS', 'VERIFICATION_PENDING'].includes(item.status) && !item.parentComplaintId));
  const load = queue.officers.find((item: any) => item.id === firstOfficer).activeTasks;
  assert.equal(load, await Complaint.countDocuments({ officerId: firstOfficer, status: { $ne: 'RESOLVED' } }));
  await Complaint.updateOne({ complaintId: otherTask.complaintId }, { $set: { slaDeadline: new Date(Date.now() - 60000) } });
  assert.equal((await request('/officer/summary', undefined, alternate)).data.stats.slaBreached, 1);
  await Officer.updateOne({ _id: secondOfficer }, { $set: { active: false } });
  assert.equal((await request('/officer/tasks', undefined, alternate)).status, 403);
  assert.equal((await request(`/complaints/${otherTask.complaintId}`, undefined, alternate)).status, 404);
});
