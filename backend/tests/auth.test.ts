import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import path from 'node:path';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

process.env.NODE_ENV = 'test';
process.env.DEMO_MODE = 'true';
process.env.JWT_SECRET = 'shinrai-test-only-secret-not-for-deployment';
const { createApp } = await import('../dist/app.js');
const { seedDemoData } = await import('../dist/services/seed.js');
const { User, Department, Officer, SlaRule } = await import('../dist/models/index.js');
const { config } = await import('../dist/config.js');
let database: MongoMemoryServer;
let server: Server;
let base: string;

before(async () => {
  database = await MongoMemoryServer.create({ binary: { version: process.env.MONGODB_VERSION || '8.0.13', downloadDir: path.resolve('.cache/mongodb') } });
  await mongoose.connect(database.getUri('shinrai_auth_test'));
  await seedDemoData();
  server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
});
after(async () => {
  if (server) await new Promise<void>((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections(); });
  await mongoose.disconnect();
  if (database) await database.stop();
});

async function request(url: string, { method = 'GET', body, cookie, origin }: { method?: string; body?: unknown; cookie?: string; origin?: string } = {}) {
  const response = await fetch(`${base}${url}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const json = response.status === 204 ? null : await response.json();
  return { response, json, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
async function login(role: string) { return request('/auth/login', { method: 'POST', body: { email: `${role}@shinrai.demo`, password: config.demoPassword } }); }

test('seed is idempotent and does not replace account passwords or modified SLA settings', async () => {
  const citizen = await User.findOne({ email: 'citizen@shinrai.demo' }).select('+passwordHash');
  await SlaRule.updateOne({ priority: 'HIGH' }, { hours: 6 });
  const savedRules = await SlaRule.find().sort({ priority: 1 }).lean();
  await seedDemoData();
  assert.equal(await User.countDocuments(), 16);
  assert.equal(await Officer.countDocuments(), 5);
  assert.equal(await Department.countDocuments(), 8);
  assert.equal((await User.findById(citizen!._id).select('+passwordHash'))!.passwordHash, citizen!.passwordHash);
  assert.equal((await SlaRule.findOne({ priority: 'HIGH' }))!.hours, 6);
  assert.deepEqual(await SlaRule.find().sort({ priority: 1 }).lean(), savedRules, 'Startup must preserve rule values, versions and audit timestamps.');
});

test('all three demo accounts receive correct role and secure, non-readable session cookies', async () => {
  for (const role of ['citizen', 'officer', 'admin']) {
    const result = await login(role);
    assert.equal(result.response.status, 200);
    assert.equal(result.json.user.role, role.toUpperCase());
    assert.ok(result.cookie);
    assert.match(result.response.headers.get('set-cookie')!, /HttpOnly/);
    assert.match(result.response.headers.get('set-cookie')!, /SameSite=Lax/);
    assert.equal(result.json.user.passwordHash, undefined);
    assert.equal(result.json.user.sessionVersion, undefined);
    assert.equal((await request('/auth/me', { cookie: result.cookie })).json.user.id, result.json.user.id);
  }
});

test('server denies anonymous and unauthorized staff access while officers retain personal citizen access', async () => {
  assert.equal((await request('/admin/summary')).response.status, 401);
  for (const role of ['citizen', 'officer', 'admin']) {
    const { cookie } = await login(role);
    for (const destination of ['citizen', 'officer', 'admin']) {
      const result = await request(`/${destination}/summary`, { cookie });
      assert.equal(result.response.status, role === destination || role === 'officer' && destination === 'citizen' ? 200 : 403);
    }
  }
  const citizen = await login('citizen');
  assert.equal((await request('/officers', { cookie: citizen.cookie })).response.status, 403);
});

test('registration validates input, normalizes email, hashes password, and creates only citizens', async () => {
  const body = { name: 'New Citizen', email: ' New.Citizen@Example.com ', password: 'CorrectPass42' };
  assert.equal((await request('/auth/register', { method: 'POST', body: { ...body, role: 'ADMIN' } })).response.status, 400);
  assert.equal((await request('/auth/register', { method: 'POST', body: { ...body, password: 'weak' } })).response.status, 400);
  const result = await request('/auth/register', { method: 'POST', body });
  assert.equal(result.response.status, 201);
  assert.equal(result.json.user.email, 'new.citizen@example.com');
  assert.equal(result.json.user.role, 'CITIZEN');
  const stored = await User.findById(result.json.user.id).select('+passwordHash');
  assert.match(stored!.passwordHash, /^scrypt:/);
  assert.notEqual(stored!.passwordHash, body.password);
  assert.equal((await request('/citizen/summary', { cookie: result.cookie })).response.status, 200);
  assert.equal((await request('/auth/register', { method: 'POST', body })).response.status, 409);
  assert.equal((await request('/auth/login', { method: 'POST', body: { email: body.email, password: body.password } })).response.status, 200);
});

test('invalid credentials and forged, expired, disabled-account sessions are rejected', async () => {
  assert.equal((await request('/auth/login', { method: 'POST', body: { email: 'admin@shinrai.demo', password: 'wrong' } })).response.status, 401);
  assert.equal((await request('/auth/me', { cookie: 'shinrai_session=not-a-jwt' })).response.status, 401);
  const result = await login('citizen');
  const expired = jwt.sign({ version: 0 }, config.jwtSecret, { subject: result.json.user.id, expiresIn: -1, issuer: 'shinrai-api', audience: 'shinrai-web' });
  assert.equal((await request('/auth/me', { cookie: `shinrai_session=${expired}` })).response.status, 401);
  await User.updateOne({ _id: result.json.user.id }, { active: false });
  assert.equal((await request('/auth/me', { cookie: result.cookie })).response.status, 401);
  await User.updateOne({ _id: result.json.user.id }, { active: true });
});

test('logout clears the cookie and revokes previously issued JWTs', async () => {
  const { cookie } = await login('officer');
  const result = await request('/auth/logout', { method: 'POST', cookie });
  assert.equal(result.response.status, 204);
  assert.match(result.response.headers.get('set-cookie')!, /Expires=Thu, 01 Jan 1970/);
  assert.equal((await request('/auth/me', { cookie })).response.status, 401);
});

test('untrusted browser origins and reserved demo registration are rejected', async () => {
  assert.equal((await request('/auth/login', { method: 'POST', origin: 'https://untrusted.example', body: { email: 'admin@shinrai.demo', password: config.demoPassword } })).response.status, 403);
  assert.equal((await request('/auth/register', { method: 'POST', body: { name: 'Reserved', email: 'reserved@shinrai.demo', password: 'Password42' } })).response.status, 400);
});

test('admin summary reports database counts and returns no password material', async () => {
  const { cookie } = await login('admin');
  const result = await request('/admin/summary', { cookie });
  assert.equal(result.response.status, 200);
  assert.equal(result.json.stats.citizens, await User.countDocuments({ role: 'CITIZEN' }));
  assert.equal(result.json.stats.departments, await Department.countDocuments());
  assert.equal(result.json.users.some((user: Record<string, unknown>) => 'passwordHash' in user || 'sessionVersion' in user), false);
});

test('login throttling returns a useful JSON error after repeated attempts', async () => {
  let last;
  for (let i = 0; i < 42; i++) last = await request('/auth/login', { method: 'POST', body: { email: 'nobody@example.com', password: 'incorrect' } });
  assert.equal(last!.response.status, 429);
  assert.match(last!.json.message, /Too many sign-in attempts/);
});
