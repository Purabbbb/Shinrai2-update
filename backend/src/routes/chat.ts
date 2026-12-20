import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { ChatSession, UnansweredQuestion } from '../models/chat.js';
import { KnowledgeChunk } from '../models/knowledge.js';
import { audienceFilter } from '../services/knowledge.js';
import { checkSafety } from '../services/intelligence.js';
import { universityConfig } from '../universityConfig.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const chatRouter = Router();
chatRouter.use(authenticate);

const chatLimit = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many chat questions. Please wait a moment.' },
});

const HINGLISH_SYNONYMS: Record<string, string[]> = {
  wifi: ['wi-fi', 'internet', 'network', 'nahi chal'],
  erp: ['portal', 'login', 'password', 'attendance', 'marks'],
  id: ['id card', 'identity', 'kho gaya', 'lost', 'reissue'],
  fee: ['fees', 'payment', 'receipt', 'upi'],
  hostel: ['mess', 'warden', 'room', 'khana'],
  exam: ['hall ticket', 'admit card', 'result'],
};

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'can', 'could',
  'what', 'which', 'who', 'whom', 'when', 'where', 'why', 'how',
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as',
  'my', 'your', 'our', 'their', 'this', 'that', 'it', 'me', 'you', 'and', 'or', 'not',
]);

function expandTerms(text: string): string[] {
  const base = text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP_WORDS.has(w));
  const expanded = new Set(base);
  for (const w of base) {
    for (const [k, syns] of Object.entries(HINGLISH_SYNONYMS)) {
      if (w === k || syns.some(s => text.toLowerCase().includes(s))) {
        expanded.add(k);
        syns.forEach(s => expanded.add(s));
      }
    }
  }
  return [...expanded].slice(0, 16);
}

async function retrieveChunks(question: string, role: string) {
  const filter = audienceFilter(role);

  // 1. Optional MongoDB Atlas Vector Search when enabled and embedding succeeds
  if (process.env.VECTOR_SEARCH_ENABLED === 'true') {
    try {
      const embResp = await fetch(`${config.aiServiceUrl}/rag/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts: [question] }),
        signal: AbortSignal.timeout(5000),
      });
      if (embResp.ok) {
        const { embeddings } = (await embResp.json()) as { embeddings?: number[][] | null };
        const queryVector = embeddings?.[0];
        if (queryVector?.length) {
          const vectorResults = await KnowledgeChunk.aggregate([
            {
              $vectorSearch: {
                index: process.env.VECTOR_INDEX_NAME || 'knowledge_vector_index',
                path: 'embedding',
                queryVector,
                numCandidates: 40,
                limit: 5,
                filter,
              },
            },
          ]);
          if (vectorResults.length) return vectorResults;
        }
      }
    } catch { /* Fall back to keyword retrieval below */ }
  }

  // 2. Keyword / BM25-style scoring fallback over KnowledgeChunk
  const terms = expandTerms(question);
  if (!terms.length) return [];
  const allChunks = await KnowledgeChunk.find(filter).limit(300).lean();
  const scored = allChunks.map(chunk => {
    const hay = `${chunk.title} ${chunk.body} ${(chunk.tags || []).join(' ')}`.toLowerCase();
    let score = 0;
    let hits = 0;
    for (const t of terms) {
      let matched = false;
      if (chunk.title.toLowerCase().includes(t)) { score += 3; matched = true; }
      if ((chunk.tags || []).some(tag => tag.toLowerCase().includes(t))) { score += 2.5; matched = true; }
      if (hay.includes(t)) { score += 1; matched = true; }
      if (matched) hits++;
    }
    return { chunk, score, hits };
  }).filter(row => row.score >= 4 && (terms.length < 2 || row.hits >= 2)).sort((a, b) => b.score - a.score);

  return scored.slice(0, 5).map(row => row.chunk);
}

chatRouter.post('/ask', chatLimit, asyncHandler(async (req, res) => {
  const body = z.object({
    question: z.string().trim().min(2).max(1000),
    sessionId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  }).strict().parse(req.body);

  const user = req.currentUser!;
  let existingSession = body.sessionId ? await ChatSession.findOne({ _id: body.sessionId, userId: user._id }) : null;
  const safety = await checkSafety(body.question);
  if (safety.isEmergency) {
    const crisisText = 'If you or someone nearby is in immediate danger or experiencing a medical, fire, or mental health crisis, please reach out to emergency support right away. You can also submit a confidential emergency report, though help is never conditional on raising a ticket.';
    let session = existingSession;
    if (!session) {
      session = await ChatSession.create({
        userId: user._id,
        title: 'Urgent Support Resources',
        messages: [],
      });
    }
    session.messages.push(
      { role: 'user', content: body.question, createdAt: new Date() },
      { role: 'assistant', content: crisisText, citations: [], found: true, suggestedIssueType: 'Emergency / Crisis', createdAt: new Date() },
    );
    await session.save();
    const assistantMsg = session.messages[session.messages.length - 1]!;
    res.json({
      sessionId: session._id.toString(),
      message: {
        id: assistantMsg._id.toString(),
        role: 'assistant',
        content: assistantMsg.content,
        citations: [],
        found: true,
        suggestedIssueType: 'Emergency / Crisis',
        isEmergency: true,
        emergencyType: safety.emergencyType,
        severity: 'CRITICAL',
        crisisHelplines: universityConfig.crisisHelplines,
        createdAt: assistantMsg.createdAt,
      },
    });
    return;
  }

  const boundedHistory = existingSession
    ? existingSession.messages.slice(-6).map(m => ({ role: m.role, content: String(m.content || '').slice(0, 1200) }))
    : [];

  const chunks = await retrieveChunks(body.question, user.role);

  let ragResult = {
    found: false,
    answer: `I couldn't find verified ${universityConfig.name} information for that question. You can raise a ticket with your question prefilled.`,
    provider: 'fallback',
  };

  if (chunks.length) {
    try {
      const resp = await fetch(`${config.aiServiceUrl}/rag/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: body.question,
          universityName: universityConfig.name,
          chunks: chunks.map(c => ({ title: c.title, body: c.body })),
          history: boundedHistory,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) ragResult = await resp.json();
      else ragResult = { found: true, answer: `Based on **${chunks[0]!.title}**:\n\n${chunks[0]!.body.slice(0, 650)}`, provider: 'local_fallback' };
    } catch {
      ragResult = { found: true, answer: `Based on **${chunks[0]!.title}**:\n\n${chunks[0]!.body.slice(0, 650)}`, provider: 'local_fallback' };
    }
  }

  // Suggest an issue type for chat-to-ticket handoff
  let suggestedIssueType: string | null = null;
  try {
    const cls = await fetch(`${config.aiServiceUrl}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: body.question.slice(0, 120), description: body.question }),
      signal: AbortSignal.timeout(4000),
    });
    if (cls.ok) {
      const data = (await cls.json()) as { category?: string };
      suggestedIssueType = data.category || null;
    }
  } catch { /* optional */ }

  if (!ragResult.found) {
    await UnansweredQuestion.create({ question: body.question, userId: user._id, userRole: user.role });
  }

  const citations = ragResult.found
    ? chunks.slice(0, 3).map(c => ({
        articleId: c.articleId || null,
        title: c.title,
        sourceType: c.sourceType,
        updatedAt: c.articleUpdatedAt || c.updatedAt || null,
      }))
    : [];

  let session = existingSession;
  if (!session) {
    session = await ChatSession.create({
      userId: user._id,
      title: body.question.slice(0, 80),
      messages: [],
    });
  }

  session.messages.push(
    { role: 'user', content: body.question, createdAt: new Date() },
    { role: 'assistant', content: ragResult.answer, citations, found: ragResult.found, suggestedIssueType, createdAt: new Date() },
  );
  await session.save();

  const assistantMsg = session.messages[session.messages.length - 1]!;
  res.json({
    sessionId: session._id.toString(),
    message: {
      id: assistantMsg._id.toString(),
      role: 'assistant',
      content: assistantMsg.content,
      citations: assistantMsg.citations,
      found: assistantMsg.found,
      suggestedIssueType: assistantMsg.suggestedIssueType,
      createdAt: assistantMsg.createdAt,
    },
  });
}));

chatRouter.get('/sessions', asyncHandler(async (req, res) => {
  const sessions = await ChatSession.find({ userId: req.currentUser!._id }).sort({ updatedAt: -1 }).limit(20);
  res.json({ sessions });
}));

chatRouter.delete('/sessions/:id', asyncHandler(async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id);
  const deleted = await ChatSession.findOneAndDelete({ _id: id, userId: req.currentUser!._id });
  if (!deleted) throw new ApiError(404, 'Chat session not found.');
  res.status(204).end();
}));

chatRouter.post('/sessions/:id/feedback', asyncHandler(async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/).parse(req.params.id);
  const body = z.object({ messageId: z.string().regex(/^[a-f0-9]{24}$/), feedback: z.enum(['UP', 'DOWN']) }).strict().parse(req.body);
  const session = await ChatSession.findOne({ _id: id, userId: req.currentUser!._id });
  if (!session) throw new ApiError(404, 'Chat session not found.');
  const msg = session.messages.id(body.messageId);
  if (!msg) throw new ApiError(404, 'Message not found.');
  msg.feedback = body.feedback;
  await session.save();
  res.json({ saved: true });
}));

chatRouter.get('/admin/unanswered', authorize('ADMIN'), asyncHandler(async (_req, res) => {
  const [questions, topSessions] = await Promise.all([
    UnansweredQuestion.find({ resolved: false }).sort({ createdAt: -1 }).limit(50),
    ChatSession.aggregate([
      { $unwind: '$messages' },
      { $match: { 'messages.role': 'user' } },
      { $group: { _id: '$messages.content', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]),
  ]);
  res.json({ unanswered: questions, topQuestions: topSessions.map(t => ({ question: t._id, count: t.count })) });
}));
