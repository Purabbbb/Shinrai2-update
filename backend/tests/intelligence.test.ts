import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

process.env.NODE_ENV = 'test'; process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'shinrai-intelligence-test-secret-not-for-deployment';
const { createApp } = await import('../dist/app.js');
const { seedDemoData } = await import('../dist/services/seed.js');
const { Complaint, Counter } = await import('../dist/models/complaint.js');
const { Department, Officer, User } = await import('../dist/models/index.js');
const { Notification } = await import('../dist/models/notification.js');
const { deliverNotices } = await import('../dist/services/notifications.js');
const { config } = await import('../dist/config.js');
const { processNextAnalysis, distanceMeters } = await import('../dist/services/intelligence.js');
let database: MongoMemoryServer; let server: Server; let ai: ChildProcess;
let base: string; let citizen: string; let other: string; let officer: string;
let aiOutput = '';
async function request(url: string, body?: unknown, cookie = citizen) {
  const response = await fetch(`${base}${url}`, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie || '', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
function input(changes: Record<string, unknown> = {}) {
  return { clientRequestId: randomUUID(), title: 'Large pothole near market entrance', description: 'A deep pothole has formed on the road outside the market entrance. Vehicles cannot safely pass this spot.',
    location: { label: 'Market entrance, test location', latitude: 28.4, longitude: 77.3, source: 'MANUAL' }, ...changes };
}
async function create(changes: Record<string, unknown> = {}, cookie = citizen) {
  const result = await request('/complaints', input(changes), cookie); assert.equal(result.status, 201); return result.data.complaint;
}
async function analyze(id: string, cookie = citizen) {
  assert.ok([200, 202].includes((await request(`/complaints/${id}/analyze`, {}, cookie)).status));
  for (let i = 0; i < 30; i++) {
    await processNextAnalysis();
    const result = await request(`/complaints/${id}`, undefined, cookie);
    if (['COMPLETE', 'FAILED'].includes(result.data.complaint.analysisState)) return result.data.complaint;
  }
  throw new Error('Analysis did not finish');
}

before(async () => {
  const probe = createServer(); await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = (probe.address() as { port: number }).port; await new Promise<void>(resolve => probe.close(() => resolve()));
  config.aiServiceUrl = `http://127.0.0.1:${port}`;
  ai = spawn(process.env.PYTHON_EXECUTABLE || 'python', ['-m', 'uvicorn', 'app.main:app', '--app-dir', path.resolve('ai-service'), '--host', '127.0.0.1', '--port', String(port)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  ai.stdout?.on('data', chunk => { aiOutput = (aiOutput + chunk).slice(-4000); }); ai.stderr?.on('data', chunk => { aiOutput = (aiOutput + chunk).slice(-4000); });
  let spawnError = ''; ai.on('error', error => { spawnError = error.message; });
  const deadline = Date.now() + 20000; let ready = false;
  while (Date.now() < deadline && !ready) {
    if (spawnError || ai.exitCode !== null) throw new Error(`AI service startup failed: ${spawnError} ${aiOutput}`);
    try { ready = (await fetch(`${config.aiServiceUrl}/health`)).ok; } catch { /* startup */ }
    if (!ready) await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, aiOutput);
  database = await MongoMemoryServer.create({ binary: { version: '8.0.13', downloadDir: path.resolve('.cache/mongodb') } });
  await mongoose.connect(database.getUri('shinrai_intelligence_test')); await seedDemoData(); await Promise.all([Complaint.init(), Counter.init()]);
  server = createApp().listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  citizen = (await request('/auth/login', { email: 'citizen@shinrai.demo', password: config.demoPassword }, '')).cookie!;
  officer = (await request('/auth/login', { email: 'officer@shinrai.demo', password: config.demoPassword }, '')).cookie!;
  other = (await request('/auth/register', { name: 'Related Citizen', email: 'related@example.com', password: 'RelatedPass42' }, '')).cookie!;
});
after(async () => {
  if (server) await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
  await mongoose.disconnect(); if (database) await database.stop();
  if (ai && ai.exitCode === null) { ai.kill(); await new Promise<void>(resolve => { ai.once('exit', () => resolve()); setTimeout(resolve, 3000).unref(); }); }
});

test('real Python analysis preserves reported category and computes routing, score, deadline and history', async () => {
  const created = await create({ title: 'Garbage overflowing near market', description: 'Rubbish bags are overflowing outside the market entrance and have remained there for days.', category: 'Pothole' });
  const complaint = await analyze(created.complaintId);
  assert.equal(complaint.analysisState, 'COMPLETE'); assert.equal(complaint.category, 'Garbage'); assert.equal(complaint.reportedCategory, 'Pothole');
  assert.equal(complaint.status, 'AI_ANALYZED'); assert.equal(complaint.departmentName, 'Sanitation'); assert.equal(complaint.officerId, null);
  assert.equal(complaint.urgencyLevel, 'LOW'); assert.ok(complaint.urgencyScore > 0 && complaint.urgencyScore < 0.4);
  assert.equal(new Date(complaint.slaDeadline).getTime(), new Date(complaint.createdAt).getTime() + 72 * 3600000);
  assert.equal(complaint.aiAnalysis.method, 'deterministic_text_rules'); assert.equal(complaint.aiAnalysis.urgency.factors.length, 6);
  assert.deepEqual(complaint.events.map((event: { type: string }) => event.type), ['SUBMITTED', 'AI_ANALYZED', 'DEPARTMENT_ROUTED']);
  assert.equal(complaint.analysisToken, undefined);
  assert.ok(complaint.aiAnalysis.warnings.some((warning: string) => warning.includes('not validated model accuracy')));
  const replay = await request(`/complaints/${created.complaintId}/analyze`, {}); assert.equal(replay.status, 200);
  assert.equal((await request(`/complaints/${created.complaintId}`)).data.complaint.events.length, 3);
});

test('committed routing alerts only active department officers once, with real context and public-only access', async () => {
  const primary = (await User.findOne({ email: 'officer@shinrai.demo' }).select('+passwordHash'))!;
  const roads = (await Department.findOne({ code: 'ROADS' }))!;
  const water = (await Department.findOne({ name: 'Water Department' }))!;
  const added = await User.create([
    { name: 'Water Officer', email: 'water-notices@example.com', role: 'OFFICER', passwordHash: primary.passwordHash },
    { name: 'Inactive Account', email: 'inactive-notices@example.com', role: 'OFFICER', active: false, passwordHash: primary.passwordHash },
    { name: 'Inactive Profile', email: 'inactive-profile@example.com', role: 'OFFICER', passwordHash: primary.passwordHash },
  ]);
  await Officer.create([
    { userId: added[0]!._id, departmentId: water._id },
    { userId: added[1]!._id, departmentId: roads._id },
    { userId: added[2]!._id, departmentId: roads._id, active: false },
  ]);
  const body = input({ location: { label: 'Department notification test crossing', latitude: 22.6, longitude: 75.8, source: 'MANUAL' } });
  const created = (await request('/complaints', body)).data.complaint;
  const filter = { type: 'DEPARTMENT_COMPLAINT', 'complaint.complaintId': created.complaintId };
  assert.equal(await Notification.countDocuments(filter), 0); // No alert before a committed route.
  const complaint = await analyze(created.complaintId);
  const notices = await Notification.find(filter); assert.equal(notices.length, 1);
  const notice = notices[0]!; assert.ok(notice.userId.equals(primary._id)); assert.equal(notice.readAt, null);
  assert.equal(notice.complaint!.title, complaint.title); assert.equal(notice.complaint!.category, 'Pothole');
  assert.equal(notice.complaint!.locationLabel, complaint.location.label); assert.equal(notice.complaint!.citizenName, complaint.citizenName);
  assert.equal(notice.complaint!.reportedAt!.toISOString(), complaint.createdAt); assert.equal(notice.complaint!.status, 'AI_ANALYZED');
  assert.equal(notice.path, `/community/reports/${complaint.complaintId}`);
  assert.equal((await request(notice.path, undefined, officer)).status, 200);
  assert.equal((await request(`/complaints/${complaint.complaintId}`, undefined, officer)).status, 404);
  assert.equal((await request('/complaints', body)).data.replayed, true);
  await request(`/complaints/${complaint.complaintId}/analyze`, { refresh: true }); await analyze(complaint.complaintId);
  await deliverNotices(Complaint); await deliverNotices(Complaint);
  assert.equal(await Notification.countDocuments(filter), 1);
  const admin = (await request('/auth/login', { email: 'admin@shinrai.demo', password: config.demoPassword }, '')).cookie!;
  const current = (await request(`/complaints/${complaint.complaintId}`)).data.complaint;
  const command = { requestId: randomUUID(), expectedVersion: current.workVersion, action: 'DEPARTMENT', departmentId: water._id.toString(), reason: 'Water utility inspection is required before road repairs.' };
  assert.equal((await request(`/complaints/${complaint.complaintId}/admin-update`, command, admin)).status, 200);
  assert.equal((await request(`/complaints/${complaint.complaintId}/admin-update`, command, admin)).status, 200);
  const routed = await Notification.find({ ...filter, userId: added[0]!._id }); assert.equal(routed.length, 1); assert.equal(routed[0]!.complaint!.departmentName, water.name);
  assert.equal(await Notification.countDocuments({ ...filter, userId: { $in: added.slice(1).map(user => user._id) } }), 0);
});

test('nearby matching and association are private, idempotent, and count distinct citizens', async () => {
  const olderRoot = await create(); await analyze(olderRoot.complaintId);
  const parent = await create(); await analyze(parent.complaintId);
  const child = await create({ location: { label: 'Private second address', latitude: 28.4004, longitude: 77.3, source: 'GPS', accuracyMeters: 8 } }, other);
  const analyzed = await analyze(child.complaintId, other);
  assert.ok(analyzed.aiAnalysis.similarCount >= 1);
  const matches = await request(`/complaints/${child.complaintId}/similar`, undefined, other);
  const match = matches.data.reports.find((item: { complaintId: string }) => item.complaintId === parent.complaintId);
  assert.equal(match.similarity, 1); assert.ok(match.distanceMeters > 40 && match.distanceMeters < 50);
  for (const field of ['title', 'description', 'location', 'citizenId', 'media', 'events']) assert.equal(match[field], undefined, field);
  assert.equal((await request(`/complaints/${parent.complaintId}`, undefined, other)).status, 404);
  assert.equal((await request(`/complaints/${child.complaintId}/similar`)).status, 404);
  const responses = await Promise.all(Array.from({ length: 3 }, () => request(`/complaints/${child.complaintId}/upvote`, { parentComplaintId: parent.complaintId }, other)));
  assert.ok(responses.every(response => response.status === 200));
  assert.equal(responses[2].data.complaint.duplicateGroup.reportCount, 2); assert.equal(responses[2].data.complaint.duplicateGroup.supportCount, 2);
  assert.equal(responses[2].data.complaint.events.filter((event: { type: string }) => event.type === 'REPORT_ASSOCIATED').length, 1);
  const sibling = await create({}, other); await analyze(sibling.complaintId, other);
  const linked = await request(`/complaints/${sibling.complaintId}/upvote`, { parentComplaintId: parent.complaintId }, other);
  assert.equal(linked.status, 200); assert.equal(linked.data.complaint.duplicateGroup.reportCount, 3); assert.equal(linked.data.complaint.duplicateGroup.supportCount, 2);
  const root = (await request(`/complaints/${parent.complaintId}`)).data.complaint;
  assert.equal(root.duplicateCount, 2); assert.equal(root.duplicateGroup.reportCount, 3);
  assert.equal((await request(`/complaints/${parent.complaintId}/upvote`, { parentComplaintId: olderRoot.complaintId })).status, 409);
  assert.equal((await request(`/complaints/${sibling.complaintId}/upvote`, { parentComplaintId: parent.complaintId })).status, 404);
  assert.equal((await request(`/complaints/${parent.complaintId}/upvote`, { parentComplaintId: parent.complaintId })).status, 403);
  assert.equal((await request(`/complaints/${parent.complaintId}/similar`, undefined, officer)).status, 404);
});

test('real reanalysis retains audited administrator priority and department overrides', async () => {
  const admin = (await request('/auth/login', { email: 'admin@shinrai.demo', password: config.demoPassword }, '')).cookie!;
  const created = await create(); let complaint = await analyze(created.complaintId);
  const target = await Department.findOne({ name: 'Water Department' }); assert.ok(target);
  for (const fields of [{ action: 'DEPARTMENT', departmentId: target._id.toString(), reason: 'Inspection found an underlying water utility fault.' },
    { action: 'PRIORITY', priority: 'HIGH', reason: 'Administrator inspection requires urgent intervention.' }]) {
    const result = await request(`/complaints/${created.complaintId}/admin-update`, { requestId: randomUUID(), expectedVersion: complaint.workVersion, ...fields }, admin);
    assert.equal(result.status, 200); complaint = result.data.complaint;
  }
  assert.equal((await request(`/complaints/${created.complaintId}/analyze`, { refresh: true })).status, 202);
  await processNextAnalysis(); const refreshed = (await request(`/complaints/${created.complaintId}`)).data.complaint;
  assert.equal(refreshed.analysisState, 'COMPLETE'); assert.equal(refreshed.urgencyLevel, 'HIGH');
  assert.equal(refreshed.departmentId, target._id.toString()); assert.equal(refreshed.slaDeadline, complaint.slaDeadline);
  assert.deepEqual(refreshed.priorityOverride, complaint.priorityOverride); assert.deepEqual(refreshed.departmentOverride, complaint.departmentOverride);
  assert.equal(refreshed.aiAnalysis.method, 'deterministic_text_rules');
});

test('text alone, proximity alone, resolved issues and old reports are not enough to match', async () => {
  const old = await create({ location: { label: 'Distant test area', latitude: 24.4, longitude: 72.3, source: 'MANUAL' } }); await analyze(old.complaintId);
  await Complaint.updateOne({ complaintId: old.complaintId }, { $set: { status: 'RESOLVED' } });
  const unrelated = await create({ title: 'Garbage outside market entrance', description: 'Trash and rubbish have been dumped at the entrance to the market.', location: { label: 'Distant test area', latitude: 24.4001, longitude: 72.3, source: 'MANUAL' } }); await analyze(unrelated.complaintId);
  const current = await create({ location: { label: 'Distant test area', latitude: 24.4002, longitude: 72.3, source: 'MANUAL' } });
  const analyzed = await analyze(current.complaintId);
  assert.equal(analyzed.aiAnalysis.similarCount, 0);
  await Complaint.collection.updateOne({ complaintId: old.complaintId }, { $set: { status: 'AI_ANALYZED', createdAt: new Date(Date.now() - 100 * 86400000) } });
  await request(`/complaints/${current.complaintId}/analyze`, { refresh: true }); await processNextAnalysis();
  assert.equal((await request(`/complaints/${current.complaintId}`)).data.complaint.aiAnalysis.similarCount, 0);
  assert.equal((await request(`/complaints/${current.complaintId}/upvote`, { parentComplaintId: old.complaintId })).status, 403);
  assert.ok(distanceMeters([179.999, 0], [-179.999, 0]) < 250); assert.equal(distanceMeters([77, 28], [77, 28]), 0);
});

test('saved matches rank by similarity then distance and exclude candidates that changed', async () => {
  async function ready(latitude: number, description?: string) {
    const created = await create({ location: { label: 'Ranking test area', latitude, longitude: 75.3, source: 'MANUAL' }, ...(description ? { description } : {}) });
    await processNextAnalysis();
    const result = (await request(`/complaints/${created.complaintId}`)).data.complaint;
    assert.equal(result.analysisState, 'COMPLETE'); return result;
  }
  const farther = await ready(26.401);
  const nearer = await ready(26.4001);
  const weaker = await ready(26.4, `${input().description} Temporary barriers and warning signs should be installed.`);
  const child = await ready(26.4);
  const matches = (await request(`/complaints/${child.complaintId}/similar`)).data.reports;
  assert.deepEqual(matches.map((item: { complaintId: string }) => item.complaintId), [nearer.complaintId, farther.complaintId, weaker.complaintId]);
  assert.ok(matches[1].similarity > matches[2].similarity);
  // A saved score must not keep a moved, recategorized or resolved report eligible.
  await Complaint.updateOne({ complaintId: farther.complaintId }, { $set: { 'location.point.coordinates': [75.3, 27.4] } });
  await Complaint.updateOne({ complaintId: nearer.complaintId }, { $set: { category: 'Garbage' } });
  await Complaint.updateOne({ complaintId: weaker.complaintId }, { $set: { status: 'RESOLVED' } });
  assert.deepEqual((await request(`/complaints/${child.complaintId}/similar`)).data.reports, []);
  for (const parent of [farther, nearer, weaker]) {
    assert.equal((await request(`/complaints/${child.complaintId}/upvote`, { parentComplaintId: parent.complaintId })).status, 409);
  }
});

test('association choices disappear during reanalysis and after a report joins or owns a group', async () => {
  async function ready() {
    const created = await create({ location: { label: 'Group eligibility test area', latitude: 25.4, longitude: 76.3, source: 'MANUAL' } });
    await processNextAnalysis();
    return (await request(`/complaints/${created.complaintId}`)).data.complaint;
  }
  const oldest = await ready(); const parent = await ready(); const child = await ready();
  assert.equal((await request(`/complaints/${parent.complaintId}/similar`)).data.reports[0].complaintId, oldest.complaintId);
  await Complaint.updateOne({ complaintId: child.complaintId }, { $set: { analysisState: 'PENDING' } });
  assert.deepEqual((await request(`/complaints/${child.complaintId}/similar`)).data.reports, []);
  assert.equal((await request(`/complaints/${child.complaintId}/upvote`, { parentComplaintId: parent.complaintId })).status, 409);
  await processNextAnalysis();
  assert.equal((await request(`/complaints/${child.complaintId}/upvote`, { parentComplaintId: parent.complaintId })).status, 200);
  assert.deepEqual((await request(`/complaints/${child.complaintId}/similar`)).data.reports, []);
  assert.deepEqual((await request(`/complaints/${parent.complaintId}/similar`)).data.reports, []);
  assert.equal((await request(`/complaints/${parent.complaintId}/upvote`, { parentComplaintId: oldest.complaintId })).status, 409);
});

test('service outage retains the report and retry recovers without duplicated milestones', async () => {
  const created = await create({ title: 'Major bus collision at junction', description: 'People are injured and trapped following a major collision at a busy school junction.' });
  const service = config.aiServiceUrl; config.aiServiceUrl = 'http://127.0.0.1:1';
  try {
    await processNextAnalysis();
    const failed = (await request(`/complaints/${created.complaintId}`)).data.complaint;
    assert.equal(failed.analysisState, 'FAILED'); assert.equal(failed.aiAnalysis, null); assert.equal(failed.status, 'SUBMITTED'); assert.equal(failed.events.length, 1);
    assert.match(failed.analysisError, /saved/);
  } finally { config.aiServiceUrl = service; }
  await request(`/complaints/${created.complaintId}/analyze`, {});
  const claims = await Promise.all([processNextAnalysis(), processNextAnalysis()]); assert.equal(claims.filter(Boolean).length, 1);
  const done = (await request(`/complaints/${created.complaintId}`)).data.complaint;
  assert.equal(done.urgencyLevel, 'HIGH'); assert.equal(done.departmentName, 'Emergency / Traffic');
  assert.equal(done.events.filter((event: { type: string }) => event.type === 'AI_ANALYZED').length, 1);
});

test('interrupted jobs and legacy Phase 2 reports can be recovered', async () => {
  const stale = await create();
  await Complaint.updateOne({ complaintId: stale.complaintId }, { $set: { analysisState: 'RUNNING', analysisToken: 'abandoned', analysisLeaseUntil: new Date(Date.now() - 1000) } });
  await processNextAnalysis(); assert.equal((await request(`/complaints/${stale.complaintId}`)).data.complaint.analysisState, 'COMPLETE');
  const legacy = await create({ category: 'Drainage', title: 'Blocked drain by the park', description: 'The drainage channel is blocked by debris and water cannot flow out.' });
  await Complaint.updateOne({ complaintId: legacy.complaintId }, { $unset: { analysisState: 1, reportedCategory: 1 } });
  assert.equal(await processNextAnalysis(), false);
  const done = await analyze(legacy.complaintId); assert.equal(done.reportedCategory, 'Drainage'); assert.equal(done.departmentName, 'Public Works');
  assert.equal((await request(`/complaints/${legacy.complaintId}/analyze`, { urgencyScore: 1 })).status, 400);
  assert.equal((await request(`/complaints/${legacy.complaintId}/analyze`, {}, other)).status, 404);
});

test('missing routing configuration remains visible instead of inventing a department', async () => {
  await Department.updateOne({ code: 'GENERAL' }, { $set: { categories: [] } });
  try {
    const created = await create({ title: 'An unexplained condition', description: 'Something unusual was noticed and needs a person to take a closer look.', category: null });
    const done = await analyze(created.complaintId);
    assert.equal(done.category, 'Other'); assert.equal(done.aiAnalysis.confidence, 0); assert.equal(done.departmentId, null); assert.equal(done.slaDeadline, null);
    assert.ok(done.aiAnalysis.warnings.some((warning: string) => warning.includes('routing needs review')));
  } finally { await Department.updateOne({ code: 'GENERAL' }, { $set: { categories: ['Other'] } }); }
});
