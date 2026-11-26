import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { createApp } from '../dist/app.js';
import { seedConfiguration } from '../dist/services/seed.js';
import { seedSampleKnowledgeArticles } from '../dist/services/knowledge.js';
import { User, Officer } from '../dist/models/index.js';
import { IssueType, CampusBlock } from '../dist/models/campus.js';
import { Complaint } from '../dist/models/complaint.js';
import { hashPassword } from '../dist/services/password.js';
import { escalateOverdue } from '../dist/services/notifications.js';

let mongod: MongoMemoryServer;
let baseUrl: string;
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

async function request(path: string, options: RequestInit & { cookie?: string } = {}) {
  const { cookie, ...init } = options;
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init.body && typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...init.headers,
    },
  });
  const setCookie = res.headers.get('set-cookie')?.split(';')[0] || '';
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, data, cookie: setCookie };
}

describe('Manavratna University Campus Helpdesk', () => {
  let studentCookie = '';
  let facultyCookie = '';
  let mentorCookie = '';
  let staffCookie = '';
  let headCookie = '';
  let adminCookie = '';
  let erpTypeId = '';
  let confidentialTypeId = '';
  let blockId = '';

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    const depts = await seedConfiguration();
    const pass = await hashPassword('CampusTest@123');

    const mentor = await User.create({ name: 'Dr. Mentor', email: 'mentor@manavratna.edu.in', passwordHash: pass, role: 'MENTOR', emailVerified: true });
    await User.create({ name: 'Aarav Student', email: 'aarav@manavratna.edu.in', passwordHash: pass, role: 'STUDENT', emailVerified: true, mentorId: mentor._id });
    await User.create({ name: 'Prof. Faculty', email: 'prof@manavratna.edu.in', passwordHash: pass, role: 'FACULTY', emailVerified: true });
    const erpDept = depts.find(d => d.code === 'ERP_ACADEMIC')!;
    const staffUser = await User.create({ name: 'ERP Staff', email: 'erpstaff@manavratna.edu.in', passwordHash: pass, role: 'STAFF', emailVerified: true });
    await Officer.create({ userId: staffUser._id, departmentId: erpDept._id, designation: 'ERP Engineer', isDepartmentHead: false });
    const headUser = await User.create({ name: 'ERP Head', email: 'erphead@manavratna.edu.in', passwordHash: pass, role: 'STAFF', emailVerified: true });
    await Officer.create({ userId: headUser._id, departmentId: erpDept._id, designation: 'ERP Head', isDepartmentHead: true });
    await User.create({ name: 'Uni Admin', email: 'admin@manavratna.edu.in', passwordHash: pass, role: 'ADMIN', emailVerified: true });

    await seedSampleKnowledgeArticles();
    const erpType = await IssueType.findOne({ name: 'ERP Portal / Password / Attendance / Marks' });
    const confType = await IssueType.findOne({ isConfidential: true });
    const block = await CampusBlock.findOne();
    erpTypeId = erpType!._id.toString();
    confidentialTypeId = confType!._id.toString();
    blockId = block!._id.toString();

    const app = createApp();
    await new Promise<void>(resolve => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const login = async (email: string) => {
      const r = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: 'CampusTest@123' }) });
      assert.equal(r.status, 200);
      return r.cookie;
    };
    studentCookie = await login('aarav@manavratna.edu.in');
    facultyCookie = await login('prof@manavratna.edu.in');
    mentorCookie = await login('mentor@manavratna.edu.in');
    staffCookie = await login('erpstaff@manavratna.edu.in');
    headCookie = await login('erphead@manavratna.edu.in');
    adminCookie = await login('admin@manavratna.edu.in');
  });

  after(async () => {
    server?.close();
    await mongoose.disconnect();
    await mongod?.stop();
  });

  it('rejects non-university email domain on registration', async () => {
    const res = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Outsider', email: 'outsider@gmail.com', password: 'Password123', accountType: 'STUDENT' }),
    });
    assert.equal(res.status, 400);
  });

  it('runs student -> mentor -> staff NOT_SOLVED -> escalation -> SOLVED -> FAQ -> RAG citation', async () => {
    // 1. Solution-before-ticket suggests ERP guide
    const suggest = await request('/api/knowledge/suggest?q=ERP%20portal%20login', { cookie: studentCookie });
    assert.equal(suggest.status, 200);
    assert.ok(suggest.data.articles.length >= 1);

    // 2. Student submits ERP issue -> goes to PENDING_MENTOR
    const sub = await request('/api/complaints', {
      method: 'POST',
      cookie: studentCookie,
      body: JSON.stringify({
        clientRequestId: randomUUID(),
        title: 'ERP portal login not working for me',
        description: 'Getting invalid session token whenever I log into the ERP portal.',
        issueTypeId: erpTypeId,
        extraFields: { erpUsername: 'MRU2024001' },
      }),
    });
    assert.equal(sub.status, 201);
    const id = sub.data.complaint.complaintId;
    assert.equal(sub.data.complaint.status, 'PENDING_MENTOR');

    // 3. Department staff cannot see PENDING_MENTOR issue
    const staffEarly = await request(`/api/staff/tasks/${id}`, { cookie: staffCookie });
    assert.equal(staffEarly.status, 404);

    // 4. Illegal transition: student cannot forward own issue via mentor endpoint
    const illegalMentor = await request(`/api/mentor/issues/${id}/action`, {
      method: 'POST',
      cookie: studentCookie,
      body: JSON.stringify({ requestId: randomUUID(), expectedVersion: 0, action: 'FORWARD' }),
    });
    assert.equal(illegalMentor.status, 403);

    // 5. Mentor forwards issue -> FORWARDED
    const fwd = await request(`/api/mentor/issues/${id}/action`, {
      method: 'POST',
      cookie: mentorCookie,
      body: JSON.stringify({ requestId: randomUUID(), expectedVersion: 0, action: 'FORWARD', note: 'Verified student ERP issue.' }),
    });
    assert.equal(fwd.status, 200);
    assert.equal(fwd.data.complaint.status, 'FORWARDED');

    // 6. Staff claims and marks NOT_SOLVED -> auto-escalates to Level 1
    const claim = await request(`/api/staff/intake/${id}/claim`, {
      method: 'POST',
      cookie: staffCookie,
      body: JSON.stringify({ requestId: randomUUID(), expectedVersion: 1 }),
    });
    assert.equal(claim.status, 200);
    assert.equal(claim.data.complaint.status, 'ACCEPTED');

    const notSolved = await request(`/api/complaints/${id}/work`, {
      method: 'POST',
      cookie: staffCookie,
      body: JSON.stringify({ requestId: randomUUID(), expectedVersion: 2, action: 'NOT_SOLVED', notes: 'Requires ERP database admin reset.' }),
    });
    assert.equal(notSolved.status, 200);
    assert.equal(notSolved.data.complaint.status, 'ESCALATED');
    assert.equal(notSolved.data.complaint.escalationLevel, 1);

    // 7. Department Head sees escalated issue and marks SOLVED with suggestAsFaq
    const headSolved = await request(`/api/complaints/${id}/work`, {
      method: 'POST',
      cookie: headCookie,
      body: JSON.stringify({ requestId: randomUUID(), expectedVersion: 3, action: 'SOLVED', notes: 'Reset ERP session cache and cleared lock.', suggestAsFaq: true }),
    });
    assert.equal(headSolved.status, 200);
    assert.equal(headSolved.data.complaint.status, 'SOLVED');

    // 8. Admin publishes FAQ suggestion
    const faqPub = await request(`/api/knowledge/faq-suggestions/${id}/publish`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ title: 'Fix ERP Invalid Session Token Error', body: 'Clear ERP session cache or request ERP cell reset.', audience: 'BOTH' }),
    });
    assert.equal(faqPub.status, 201);

    // 9. Chatbot answers with citation, and returns found=false for unknown query
    const chatHit = await request('/api/chat/ask', {
      method: 'POST',
      cookie: studentCookie,
      body: JSON.stringify({ question: 'How do I fix ERP invalid session token?' }),
    });
    assert.equal(chatHit.status, 200);
    assert.equal(chatHit.data.message.found, true);
    assert.ok(chatHit.data.message.citations.length >= 1);

    const chatMiss = await request('/api/chat/ask', {
      method: 'POST',
      cookie: studentCookie,
      body: JSON.stringify({ question: 'What is the cafeteria pizza price in Antarctica?' }),
    });
    assert.equal(chatMiss.status, 200);
    assert.equal(chatMiss.data.message.found, false);
  });

  it('routes faculty issues directly and keeps confidential issues hidden from feed', async () => {
    const facRes = await request('/api/complaints', {
      method: 'POST',
      cookie: facultyCookie,
      body: JSON.stringify({
        clientRequestId: randomUUID(),
        title: 'Faculty ERP attendance sync issue',
        description: 'Attendance uploaded in morning is not reflecting on ERP.',
        issueTypeId: erpTypeId,
        extraFields: { erpUsername: 'FAC-105' },
      }),
    });
    assert.equal(facRes.status, 201);
    assert.equal(facRes.data.complaint.status, 'FORWARDED');

    const confRes = await request('/api/complaints', {
      method: 'POST',
      cookie: studentCookie,
      body: JSON.stringify({
        clientRequestId: randomUUID(),
        title: 'Confidential ragging concern in hostel',
        description: 'Reporting a confidential ragging incident for immediate review.',
        issueTypeId: confidentialTypeId,
      }),
    });
    assert.equal(confRes.status, 201);
    assert.equal(confRes.data.complaint.isConfidential, true);

    const feed = await request('/api/community/reports', { cookie: facultyCookie });
    assert.equal(feed.status, 200);
    assert.ok(!feed.data.reports.some((r: any) => r.complaintId === confRes.data.complaint.complaintId));
  });

  it('escalates overdue issues on SLA breach', async () => {
    const overdue = await request('/api/complaints', {
      method: 'POST',
      cookie: facultyCookie,
      body: JSON.stringify({
        clientRequestId: randomUUID(),
        title: 'Overdue SLA test issue',
        description: 'Testing automatic SLA breach escalation.',
        issueTypeId: erpTypeId,
        extraFields: { erpUsername: 'FAC-105' },
      }),
    });
    const cid = overdue.data.complaint.complaintId;
    await Complaint.updateOne({ complaintId: cid }, { $set: { slaDeadline: new Date(Date.now() - 60000) } });
    const count = await escalateOverdue();
    assert.ok(count >= 1);
    const updated = await Complaint.findOne({ complaintId: cid });
    assert.equal(updated!.status, 'ESCALATED');
    assert.ok(updated!.escalationLevel >= 1);
  });

  it('supports Lost & Found posting, matching, and claim verification', async () => {
    const lost = await request('/api/lost-found', {
      method: 'POST',
      cookie: studentCookie,
      body: JSON.stringify({
        kind: 'LOST',
        title: 'Lost blue university ID card',
        category: 'ID_CARD',
        description: 'Lost my blue university ID card with black lanyard near library.',
        blockId,
      }),
    });
    assert.equal(lost.status, 201);

    const found = await request('/api/lost-found', {
      method: 'POST',
      cookie: facultyCookie,
      body: JSON.stringify({
        kind: 'FOUND',
        title: 'Found blue university ID card',
        category: 'ID_CARD',
        description: 'Found a blue university ID card with black lanyard outside library.',
        blockId,
        depositedAtSecurity: true,
      }),
    });
    assert.equal(found.status, 201);

    const claim = await request(`/api/lost-found/${found.data.item._id}/claim`, {
      method: 'POST',
      cookie: studentCookie,
      body: JSON.stringify({ proofDetails: 'Enrollment number MRU2024001 on back.' }),
    });
    assert.equal(claim.status, 200);
    const claimId = claim.data.item.claims[0]._id;

    const verify = await request(`/api/lost-found/${found.data.item._id}/verify-claim`, {
      method: 'POST',
      cookie: facultyCookie,
      body: JSON.stringify({ claimId, decision: 'APPROVE' }),
    });
    assert.equal(verify.status, 200);
    assert.equal(verify.data.item.status, 'RETURNED');
  });
});
