import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

process.env.NODE_ENV = 'test'; process.env.DEMO_MODE = 'true'; process.env.JWT_SECRET = 'staff-workspace-test-secret-not-for-deployment';
const { createApp } = await import('../dist/app.js');
const { seedDemoData } = await import('../dist/services/seed.js');
const { User, Officer, Department } = await import('../dist/models/index.js');
const { Complaint, Counter } = await import('../dist/models/complaint.js');
let database: MongoMemoryServer; let server: Server; let base: string; let admin: string; let roads: any; let electricity: any;
async function request(url: string, body?: unknown, cookie = '', method?: string) {
  const response = await fetch(base + url, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, data: response.status === 204 ? null : await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] || '' };
}
const password = 'StaffWorkspacePass42';
async function citizen() { const email = `staff-citizen-${randomUUID()}@example.com`; const registered = await request('/auth/register', { name: 'Personal Citizen', email, password }); assert.equal(registered.status, 201); return { email, cookie: registered.cookie, id: registered.data.user.id }; }
async function newOfficer(department = electricity) {
  const email = `staff-officer-${randomUUID()}@example.com`;
  const created = await request('/officers', { name: 'Field Inspector', email, password, departmentId: department._id.toString(), designation: 'Electrical Inspector' }, admin);
  assert.equal(created.status, 201);
  const login = await request('/auth/login', { email, password }); assert.equal(login.status, 200);
  return { profileId: created.data.id, id: login.data.user.id, cookie: login.cookie, email };
}
async function report(cookie: string) {
  const result = await request('/complaints', { clientRequestId: randomUUID(), title: 'Broken streetlight near the test crossing', description: 'The streetlight does not switch on at night and pedestrians cannot see the crossing.', category: 'Broken Streetlight', location: { label: 'Isolated test crossing', latitude: 24.4, longitude: 78.8, source: 'MANUAL' } }, cookie);
  assert.equal(result.status, 201); return result.data.complaint;
}
async function routed(item: any, department = electricity) {
  // Isolated fixture for authorization checks; live browser coverage runs real analysis.
  await Complaint.updateOne({ _id: item.id }, { $set: { status: 'AI_ANALYZED', analysisState: 'COMPLETE', departmentId: department._id, departmentName: department.name, analyzedAt: new Date() } });
}
before(async () => {
  database = await MongoMemoryServer.create({ binary: { version: '8.0.13', downloadDir: path.resolve('.cache/mongodb') } });
  await mongoose.connect(database.getUri('staff_workspaces')); await seedDemoData(); await Promise.all([Complaint.init(), Counter.init()]);
  roads = await Department.findOne({ code: 'ROADS' }); electricity = await Department.findOne({ code: 'ELECTRICITY' });
  server = createApp().listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  admin = (await request('/auth/login', { email: 'admin@shinrai.demo', password: 'Shinrai@123', portal: 'ADMIN' })).cookie;
});
after(async () => { if (server) await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }); await mongoose.disconnect(); if (database) await database.stop(); });

test('staff credentials are not public and administrator sign-in never grants a citizen staff privileges', async () => {
  assert.deepEqual((await request('/auth/demo')).data, { enabled: true });
  const person = await citizen();
  const denied = await request('/auth/login', { email: person.email, password, portal: 'ADMIN' });
  assert.equal(denied.status, 403); assert.equal(denied.cookie, '');
  assert.equal((await request('/admin/summary', undefined, person.cookie)).status, 403);
  assert.equal((await request('/officers', { name: 'Forbidden', email: 'forbidden@example.com', password, departmentId: electricity._id.toString() }, person.cookie)).status, 403);
  assert.equal((await request('/officers', { name: 'Forbidden', email: 'forbidden@example.com', password, departmentId: electricity._id.toString(), role: 'ADMIN' }, admin)).status, 400);
});

test('one newly created officer login supports personal reporting and scoped staff workspaces', async () => {
  const officer = await newOfficer(); const item = await report(officer.cookie);
  assert.equal(item.citizenId, officer.id);
  assert.equal((await request('/citizen/summary', undefined, officer.cookie)).data.stats.total, 1);
  assert.equal((await request('/officer/summary', undefined, officer.cookie)).status, 200);
  const mine = (await request('/complaints', undefined, officer.cookie)).data.complaints; assert.equal(mine.length, 1); assert.equal(mine[0].complaintId, item.complaintId);
  assert.equal((await request(`/complaints/${item.complaintId}`, undefined, officer.cookie)).status, 200);
  assert.equal((await request(`/officer/tasks/${item.complaintId}`, undefined, officer.cookie)).status, 404);
  assert.equal((await request('/admin/summary', undefined, officer.cookie)).status, 403);
});

test('granting officer access preserves the citizen identity, password and complaints and revokes old sessions', async () => {
  const person = await citizen(); const item = await report(person.cookie);
  const hash = (await User.findById(person.id).select('+passwordHash'))!.passwordHash;
  const fields = { accountMode: 'EXISTING', email: person.email, departmentId: electricity._id.toString(), designation: 'Streetlight Maintenance Officer' };
  assert.equal((await request('/officers', { ...fields, password: 'DoNotReplacePass42' }, admin)).status, 400);
  const created = await request('/officers', fields, admin); assert.equal(created.status, 201);
  const saved = (await User.findById(person.id).select('+passwordHash'))!;
  assert.equal(saved.passwordHash, hash); assert.equal(saved.role, 'OFFICER'); assert.equal(saved.name, 'Personal Citizen');
  assert.equal((await request('/auth/me', undefined, person.cookie)).status, 401);
  const login = await request('/auth/login', { email: person.email, password }); assert.equal(login.status, 200); assert.equal(login.data.user.id, person.id);
  assert.equal((await request('/citizen/summary', undefined, login.cookie)).data.stats.total, 1);
  assert.equal((await request(`/complaints/${item.complaintId}`, undefined, login.cookie)).data.complaint.citizenId, person.id);
  assert.equal((await request('/officers', fields, admin)).status, 409);
  assert.equal(await Officer.countDocuments({ userId: person.id }), 1);
});

test('personal ownership never authorizes officer mutations on work assigned to someone else', async () => {
  const owner = await newOfficer(); const worker = await newOfficer(); const item = await report(owner.cookie); await routed(item);
  const assigned = await request(`/complaints/${item.complaintId}/assign`, { requestId: randomUUID(), expectedVersion: 0, officerId: worker.profileId }, admin);
  assert.equal(assigned.status, 200);
  const command = { requestId: randomUUID(), expectedVersion: assigned.data.complaint.workVersion };
  assert.equal((await request(`/complaints/${item.complaintId}`, undefined, owner.cookie)).status, 200);
  assert.equal((await request(`/officer/tasks/${item.complaintId}`, undefined, owner.cookie)).status, 404);
  assert.equal((await request(`/complaints/${item.complaintId}/work`, { ...command, action: 'ACCEPT' }, owner.cookie)).status, 404);
  assert.equal((await request(`/complaints/${item.complaintId}/resolve`, command, owner.cookie)).status, 404);
  assert.equal((await request(`/officer/tasks/${item.complaintId}`, undefined, worker.cookie)).status, 200);
  assert.equal((await request(`/complaints/${item.complaintId}/analyze`, {}, worker.cookie)).status, 404);
  assert.equal((await request(`/complaints/${item.complaintId}/resolve`, { ...command, notes: 'Replacement lamp tested and working.' }, worker.cookie)).status, 200);
  assert.equal((await request(`/complaints/${item.complaintId}`, undefined, owner.cookie)).data.complaint.status, 'RESOLVED');
});

test('new department officers see pre-existing intake and city browsing never exposes another case private record', async () => {
  const person = await citizen(); const item = await report(person.cookie); await routed(item);
  const electrical = await newOfficer(); const roadOfficer = await newOfficer(roads);
  const intake = await request(`/officer/intake?search=${item.complaintId}`, undefined, electrical.cookie);
  assert.equal(intake.status, 200); assert.equal(intake.data.total, 1); assert.equal(intake.data.reports[0].canWork, false);
  assert.equal((await request(`/officer/intake?search=${item.complaintId}`, undefined, roadOfficer.cookie)).data.total, 0);
  const city = await request(`/officer/intake?scope=city&search=${item.complaintId}`, undefined, roadOfficer.cookie);
  assert.equal(city.data.total, 1);
  for (const field of ['citizenId', 'workEvidence', 'resolutionNotes', 'notificationOutbox', 'workRequests', 'resolutionReviews']) assert.equal(city.data.reports[0][field], undefined);
  assert.equal((await request(`/complaints/${item.complaintId}`, undefined, roadOfficer.cookie)).status, 404);
  assert.equal((await request(`/officer/intake?departmentId=${electricity._id}`, undefined, roadOfficer.cookie)).status, 400);
  assert.equal((await request('/officer/intake', undefined, person.cookie)).status, 403);
  await Officer.updateOne({ _id: electrical.profileId }, { $set: { active: false } });
  assert.equal((await request('/officer/intake', undefined, electrical.cookie)).status, 403);
  assert.equal((await request('/citizen/summary', undefined, electrical.cookie)).status, 200);
});
