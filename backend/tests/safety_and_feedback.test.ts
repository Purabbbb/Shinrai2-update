import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

let mongo: MongoMemoryServer;
let appServer: http.Server;
let mockAiServer: http.Server;
let baseUrl = '';
let ragCalls = 0;

before(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri('shinrai_safety_test');
  process.env.DEMO_MODE = 'true';
  process.env.DEMO_PASSWORD = 'TestPassword@123';
  process.env.JWT_SECRET = 'test-secret-key-for-safety-and-feedback-tests-12345';
  process.env.CAMPUS_SECURITY_PHONE = '+91-129-4198000';
  process.env.NATIONAL_EMERGENCY_NUMBER = '112';

  // Mock AI service on an ephemeral port
  mockAiServer = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    res.setHeader('Content-Type', 'application/json');

    if (req.url === '/safety/check') {
      const txt = `${body.title || ''} ${body.description || ''} ${body.text || ''}`.toLowerCase();
      const isEmergency = txt.includes('suicide') || txt.includes('fainted') || txt.includes('fire broke out');
      res.end(JSON.stringify({
        isEmergency,
        emergencyType: txt.includes('suicide') ? 'SELF_HARM_SUICIDE' : txt.includes('fainted') ? 'MEDICAL_EMERGENCY' : isEmergency ? 'FIRE_ELECTRICAL_HAZARD' : null,
        matchedSignals: isEmergency ? ['emergency_signal'] : [],
        severity: isEmergency ? 'CRITICAL' : null,
      }));
      return;
    }

    if (req.url === '/classify') {
      res.end(JSON.stringify({
        category: 'Wi-Fi / Network',
        secondaryCategories: ['Computer Lab Equipment'],
        confidence: 0.91,
        source: 'llm',
        matchedTerms: ['wifi'],
        method: 'llm+rules',
        model: 'llama-3.3-70b-versatile',
        detectedLanguage: 'en',
        suspectedEmergency: false,
        isEmergency: false,
        emergencyType: null,
        matchedSignals: [],
        severity: null,
        llmAssessment: { urgencyScore: 0.52, reasons: ['Campus Wi-Fi down'], suspectedEmergency: false },
        version: 'test-1.0',
        warnings: [],
      }));
      return;
    }

    if (req.url === '/duplicates') {
      res.end(JSON.stringify({ method: 'weighted_token_cosine', matches: [] }));
      return;
    }

    if (req.url === '/urgency') {
      res.end(JSON.stringify({
        score: 0.52,
        level: 'MEDIUM',
        factors: [
          { name: 'Issue type', contribution: 0.28, reason: 'Base score' },
          { name: 'LLM assessment', contribution: 0.52, reason: 'Weighted blend' },
        ],
        thresholds: { medium: 0.4, high: 0.7 },
        method: 'llm+rules',
        model: 'llama-3.3-70b-versatile',
        version: 'test-1.0',
      }));
      return;
    }

    if (req.url === '/rag/answer') {
      ragCalls += 1;
      res.end(JSON.stringify({ found: true, answer: 'Mock RAG answer', provider: 'groq' }));
      return;
    }

    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  await new Promise<void>(resolve => mockAiServer.listen(0, '127.0.0.1', resolve));
  const aiAddr = mockAiServer.address() as { port: number };
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${aiAddr.port}`;

  await mongoose.connect(process.env.MONGODB_URI);
  const { seedDemoData } = await import('../dist/services/seed.js');
  await seedDemoData();

  const { createApp } = await import('../dist/app.js');
  const app = createApp();
  appServer = http.createServer(app);
  await new Promise<void>(resolve => appServer.listen(0, '127.0.0.1', resolve));
  const addr = appServer.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>(resolve => appServer?.close(() => resolve()));
  await new Promise<void>(resolve => mockAiServer?.close(() => resolve()));
  await mongoose.disconnect();
  await mongo?.stop();
});

async function login(email: string) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: process.env.DEMO_PASSWORD }),
  });
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie')?.split(';')[0] || '';
  assert.ok(cookie);
  return cookie;
}

test('emergency complaint escalates immediately as confidential CRITICAL and notifies admins', async () => {
  const studentCookie = await login('student@manavrachna.demo');
  const res = await fetch(`${baseUrl}/api/complaints`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: studentCookie },
    body: JSON.stringify({
      clientRequestId: randomUUID(),
      title: 'Student fainted in G block',
      description: 'A student fainted and is unconscious near G block entrance, please send help.',
      location: { label: 'G Block Ground Floor' },
    }),
  });
  assert.equal(res.status, 201);
  const data = (await res.json()) as any;
  assert.equal(data.complaint.category, 'Emergency / Crisis');
  assert.equal(data.complaint.isConfidential, true);
  assert.equal(data.complaint.urgencyLevel, 'CRITICAL');
  assert.equal(data.complaint.escalationLevel, 2);
  assert.equal(data.complaint.status, 'ESCALATED');
  assert.equal(data.emergency.isEmergency, true);
  assert.equal(data.emergency.emergencyType, 'MEDICAL_EMERGENCY');

  const adminCookie = await login('admin@manavrachna.demo');
  const notifRes = await fetch(`${baseUrl}/api/notifications`, { headers: { cookie: adminCookie } });
  assert.equal(notifRes.status, 200);
  const notifData = (await notifRes.json()) as any;
  assert.ok(notifData.notifications.some((n: any) => n.type === 'EMERGENCY_CRISIS'));
});

test('emergency chat returns crisis helplines without running RAG or UnansweredQuestion', async () => {
  const studentCookie = await login('student@manavrachna.demo');
  const beforeRag = ragCalls;
  const res = await fetch(`${baseUrl}/api/chat/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: studentCookie },
    body: JSON.stringify({ question: 'I feel like suicide and need help' }),
  });
  assert.equal(res.status, 200);
  const data = (await res.json()) as any;
  assert.equal(data.message.isEmergency, true);
  assert.equal(data.message.emergencyType, 'SELF_HARM_SUICIDE');
  assert.equal(data.message.crisisHelplines.campusSecurityPhone, '+91-129-4198000');
  assert.equal(ragCalls, beforeRag);

  const { UnansweredQuestion } = await import('../dist/models/chat.js');
  const unansweredCount = await UnansweredQuestion.countDocuments({ question: /suicide/i });
  assert.equal(unansweredCount, 0);
});

test('processNextAnalysis accepts llm+rules zod fields and admin overrides record AiOverride', async () => {
  const studentCookie = await login('student@manavrachna.demo');
  const createRes = await fetch(`${baseUrl}/api/complaints`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: studentCookie },
    body: JSON.stringify({
      clientRequestId: randomUUID(),
      title: 'Wi-Fi not working in K block',
      description: 'Campus wifi disconnects repeatedly in K block second floor classrooms.',
      location: { label: 'K Block · 2nd Floor', blockName: 'K Block' },
    }),
  });
  assert.equal(createRes.status, 201);
  const created = (await createRes.json()) as any;

  const { processNextAnalysis } = await import('../dist/services/intelligence.js');
  let processedCount = 0;
  while (await processNextAnalysis()) processedCount += 1;
  assert.ok(processedCount >= 1);

  const adminCookie = await login('admin@manavrachna.demo');
  const detailRes = await fetch(`${baseUrl}/api/admin/complaints/${created.complaint.complaintId}`, {
    headers: { cookie: adminCookie },
  });
  const detail = (await detailRes.json()) as any;
  assert.equal(detail.complaint.aiAnalysis.method, 'llm+rules');
  assert.equal(detail.complaint.aiAnalysis.detectedLanguage, 'en');

  const overrideRes = await fetch(`${baseUrl}/api/complaints/${created.complaint.complaintId}/admin-update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', cookie: adminCookie },
    body: JSON.stringify({
      requestId: randomUUID(),
      expectedVersion: detail.complaint.workVersion,
      action: 'PRIORITY',
      priority: 'HIGH',
      reason: 'Entire K block lab exam affected',
    }),
  });
  assert.equal(overrideRes.status, 200);

  const feedbackRes = await fetch(`${baseUrl}/api/admin/ai-feedback`, { headers: { cookie: adminCookie } });
  assert.equal(feedbackRes.status, 200);
  const feedback = (await feedbackRes.json()) as any;
  assert.ok(feedback.totalOverrides >= 1);

  const hotspotsRes = await fetch(`${baseUrl}/api/admin/hotspots`, { headers: { cookie: adminCookie } });
  assert.equal(hotspotsRes.status, 200);
  const hotspots = (await hotspotsRes.json()) as any;
  assert.equal(hotspots.windowDays, 7);
});
