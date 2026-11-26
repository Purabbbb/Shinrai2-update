import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rmdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import type { Server } from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'shinrai-complaint-test-secret-not-for-deployment';
const uploadRoot = path.resolve('.data', `complaint-test-${randomUUID()}`);
process.env.UPLOAD_DIR = uploadRoot;
const { createApp } = await import('../dist/app.js');
const { seedDemoData } = await import('../dist/services/seed.js');
const { Complaint, Counter } = await import('../dist/models/complaint.js');
const { config } = await import('../dist/config.js');
let database: MongoMemoryServer;
let server: Server;
let base: string;
let citizen: string;
let other: string;
let admin: string;
let officer: string;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');

async function request(url: string, body?: unknown, cookie = citizen) {
  const response = await fetch(`${base}${url}`, { method: body ? 'POST' : 'GET',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}),
  });
  return { status: response.status, json: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
function input(overrides: Record<string, unknown> = {}) {
  return { clientRequestId: randomUUID(), title: 'Pothole near Sector 21 market', description: 'A deep pothole is blocking the approach to the market. It appeared after the recent rain.',
    location: { label: 'Sector 21 market, Faridabad', latitude: 28.4089, longitude: 77.3178, source: 'MANUAL' }, ...overrides };
}
function multipart(body = input(), files = [{ name: 'road.png', type: 'image/png', data: png, field: 'images' }]) {
  const form = new FormData();
  for (const [key, value] of Object.entries(body)) form.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  for (const file of files) form.append(file.field, new Blob([new Uint8Array(file.data)], { type: file.type }), file.name);
  return form;
}
async function closeServer() {
  if (server) await new Promise<void>((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections(); });
}
async function startServer() {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
}
before(async () => {
  await mkdir(uploadRoot, { recursive: true });
  database = await MongoMemoryServer.create({ binary: { version: '8.0.13', downloadDir: path.resolve('.cache/mongodb') } });
  await mongoose.connect(database.getUri('shinrai_complaint_test'));
  await seedDemoData();
  await Promise.all([Complaint.init(), Counter.init()]);
  await startServer();
  for (const role of ['citizen', 'admin', 'officer']) {
    const result = await request('/auth/login', { email: `${role}@shinrai.demo`, password: config.demoPassword }, '');
    assert.equal(result.status, 200);
    if (role === 'citizen') citizen = result.cookie!;
    if (role === 'admin') admin = result.cookie!;
    if (role === 'officer') officer = result.cookie!;
  }
  other = (await request('/auth/register', { name: 'Other citizen', email: 'other@test.example', password: 'OtherPass42' }, '')).cookie!;
});
after(async () => {
  await closeServer();
  await mongoose.disconnect();
  if (database) await database.stop();
  // Only this test's generated directory and its individual files are removed.
  assert.equal(path.dirname(uploadRoot), path.resolve('.data'));
  for (const file of await readdir(uploadRoot)) await unlink(path.join(uploadRoot, file));
  await rmdir(uploadRoot);
});

test('empty citizen dashboard reports actual zero counts', async () => {
  const result = await request('/citizen/summary');
  assert.equal(result.status, 200);
  assert.equal(result.json.phase, 9);
  assert.deepEqual(result.json.stats, { total: 0, open: 0, resolved: 0, pendingActions: 0 });
  assert.deepEqual(result.json.recentComplaints, []);
});

test('JSON submission saves ownership, GeoJSON, initial event, and unassigned defaults', async () => {
  const result = await request('/complaints', input());
  assert.equal(result.status, 201);
  const complaint = result.json.complaint;
  assert.equal(complaint.complaintId, 'SHN-1001');
  assert.equal(complaint.status, 'SUBMITTED');
  for (const field of ['category', 'aiAnalysis', 'urgencyScore', 'urgencyLevel', 'departmentId', 'officerId', 'slaDeadline', 'resolvedAt']) assert.equal(complaint[field], null, field);
  assert.equal(complaint.events.length, 1);
  assert.equal(complaint.events[0].type, 'SUBMITTED');
  assert.equal(complaint.requestHash, undefined);
  assert.equal(complaint.clientRequestId, undefined);
  const stored = await Complaint.findById(complaint.id);
  assert.deepEqual(Array.from(stored!.location!.point!.coordinates), [77.3178, 28.4089]);
  assert.equal(stored!.citizenId.toString(), (await request('/auth/me')).json.user.id);
  assert.equal((await request(`/complaints/${complaint.id}`)).json.complaint.complaintId, 'SHN-1001');
});

test('private evidence survives API restart and Mongo reconnect; other citizens and officers cannot read it', async () => {
  const result = await request('/complaints', multipart(input({ category: 'Pothole' })));
  assert.equal(result.status, 201);
  const complaint = result.json.complaint;
  const media = complaint.media[0];
  assert.equal(media.storageKey, undefined);
  assert.equal(media.originalName, 'road.png');
  await closeServer();
  await mongoose.disconnect();
  await mongoose.connect(database.getUri('shinrai_complaint_test'));
  await startServer();
  for (const cookie of [citizen, admin]) {
    assert.equal((await request(`/complaints/${complaint.complaintId}`, undefined, cookie)).status, 200);
    const response = await fetch(`${base.replace(/\/api$/, '')}${media.url}`, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.match(response.headers.get('cache-control')!, /private.*no-store/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  }
  for (const [cookie, status] of [[other, 404], [officer, 404], ['', 401]] as const) {
    assert.equal((await request(`/complaints/${complaint.complaintId}`, undefined, cookie)).status, status);
    const response = await fetch(`${base.replace(/\/api$/, '')}${media.url}`, { headers: cookie ? { Cookie: cookie } : {} });
    assert.equal(response.status, status);
  }
  assert.equal((await request(`/complaints/${complaint.complaintId}/media/${'0'.repeat(24)}`)).status, 404);
  assert.equal((await request('/complaints/not-an-id')).status, 404);
});

test('video evidence supports byte ranges for browser playback', async () => {
  // Container header fixture tests serving, not a video decoder or playable codec.
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(20)]);
  const result = await request('/complaints', multipart(input(), [{ name: 'clip.mp4', type: 'video/mp4', data: mp4, field: 'video' }]));
  assert.equal(result.status, 201);
  const response = await fetch(`${base.replace(/\/api$/, '')}${result.json.complaint.media[0].url}`, { headers: { Cookie: citizen, Range: 'bytes=0-7' } });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-type'), 'video/mp4');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), mp4.subarray(0, 8));
});

test('retries, concurrent retries, and parallel reports preserve unique IDs and avoid extra media', async () => {
  const body = input();
  const first = await request('/complaints', multipart(body));
  const count = await Complaint.countDocuments();
  const files = await readdir(uploadRoot);
  const replay = await request('/complaints', multipart(body));
  assert.equal(replay.status, 200);
  assert.equal(replay.json.replayed, true);
  assert.equal(first.json.complaint.id, replay.json.complaint.id);
  assert.equal((await request('/complaints', multipart({ ...body, title: 'Different submitted details' }))).status, 409);
  assert.equal(await Complaint.countDocuments(), count);
  assert.deepEqual(await readdir(uploadRoot), files);
  const concurrentBody = input();
  const responses = await Promise.all(Array.from({ length: 3 }, () => request('/complaints', multipart(concurrentBody))));
  assert.equal(responses.filter(result => result.status === 201).length, 1);
  assert.ok(responses.every(result => [200, 201].includes(result.status)));
  assert.equal(new Set(responses.map(result => result.json.complaint.id)).size, 1);
  assert.equal((await readdir(uploadRoot)).length, files.length + 1);
  const parallel = await Promise.all(Array.from({ length: 3 }, () => request('/complaints', input())));
  assert.ok(parallel.every(result => result.status === 201));
  assert.equal(new Set(parallel.map(result => result.json.complaint.complaintId)).size, 3);
});

test('invalid fields, forged ownership/status, and disallowed roles cannot create complaints', async () => {
  const before = await Complaint.countDocuments();
  for (const changes of [
    { title: 'a' }, { description: 'short' }, { category: 'Invented' }, { status: 'RESOLVED' }, { citizenId: new mongoose.Types.ObjectId().toString() },
    { location: { label: 'Invalid', latitude: 91, longitude: 77, source: 'GPS' } },
    { location: { label: 'Invalid', latitude: 28, longitude: 181, source: 'MAP' } },
    { location: { label: 'Missing coords', source: 'MANUAL' } }, { clientRequestId: 'invalid' },
  ]) assert.equal((await request('/complaints', input(changes))).status, 400, JSON.stringify(changes));
  assert.equal((await request('/complaints', input(), '')).status, 401);
  assert.equal((await request('/complaints', input(), admin)).status, 403);
  assert.equal(await Complaint.countDocuments(), before);
});

test('invalid file contents, type, size, count and malformed forms leave no files or complaints', async () => {
  const before = await Complaint.countDocuments();
  const files = await readdir(uploadRoot);
  const valid = { name: 'road.png', type: 'image/png', data: png, field: 'images' };
  for (const [file, status] of [
    [{ ...valid, data: Buffer.from('<script>malicious</script>') }, 400],
    [{ ...valid, name: 'road.html' }, 400], [{ ...valid, type: 'image/svg+xml' }, 400],
    [{ ...valid, data: Buffer.alloc(0) }, 400], [{ ...valid, data: Buffer.alloc(5 * 1024 * 1024 + 1) }, 413],
    [{ ...valid, name: 'clip.mp4', type: 'video/mp4', data: Buffer.alloc(20 * 1024 * 1024 + 1), field: 'video' }, 413],
  ] as const) assert.equal((await request('/complaints', multipart(input(), [file]))).status, status);
  assert.equal((await request('/complaints', multipart(input(), Array(4).fill(valid)))).status, 400);
  const repeated = multipart(); repeated.append('title', 'Duplicate title');
  assert.equal((await request('/complaints', repeated)).status, 400);
  const extra = multipart(); extra.set('status', 'RESOLVED');
  assert.equal((await request('/complaints', extra)).status, 400);
  const malformed = await fetch(`${base}/complaints`, { method: 'POST', headers: { Cookie: citizen, 'Content-Type': 'multipart/form-data; boundary=broken' }, body: 'not a multipart form' });
  assert.equal(malformed.status, 400);
  assert.equal(await Complaint.countDocuments(), before);
  assert.deepEqual(await readdir(uploadRoot), files);
});

test('search, filters, pagination and summaries respect ownership and actual database values', async () => {
  const mine = await request('/complaints', input({ title: 'Drainage [A+B] near park', category: 'Drainage' }));
  await request('/complaints', input({ title: 'Drainage [A+B] from another citizen', category: 'Drainage' }), other);
  const results = await request('/complaints?search=%5BA%2BB%5D&category=Drainage&status=SUBMITTED');
  assert.equal(results.json.total, 1);
  assert.equal(results.json.complaints[0].id, mine.json.complaint.id);
  const first = await request('/complaints?limit=2&sort=oldest');
  const second = await request('/complaints?limit=2&sort=oldest&page=2');
  assert.equal(first.json.complaints.length, 2);
  assert.equal(first.json.complaints[0].complaintId, 'SHN-1001');
  assert.notEqual(first.json.complaints[1].id, second.json.complaints[0].id);
  assert.equal((await request('/complaints?status=RESOLVED')).json.total, 0);
  for (const query of ['limit=51', 'page=0', 'search[$ne]=x', 'status=FAKE']) assert.equal((await request(`/complaints?${query}`)).status, 400);
  const me = (await request('/auth/me')).json.user;
  const summary = (await request('/citizen/summary')).json;
  const mineCount = await Complaint.countDocuments({ citizenId: me.id });
  assert.deepEqual(summary.stats, { total: mineCount, open: mineCount, resolved: 0, pendingActions: 0 });
  assert.equal(summary.recentComplaints.length, 5);
  assert.ok(summary.recentComplaints.every((item: { citizenId: string }) => item.citizenId === me.id));
  assert.equal((await request('/complaints', undefined, admin)).json.total, await Complaint.countDocuments());
  const personalOfficerReports = await request('/complaints', undefined, officer); assert.equal(personalOfficerReports.status, 200); assert.equal(personalOfficerReports.json.total, 0);
  assert.equal((await request('/complaints', undefined, other)).json.total, 1);
});
