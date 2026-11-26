import express, { Router } from 'express';
import { z } from 'zod';
import { authenticate, authorize } from '../middleware/auth.js';
import { Complaint } from '../models/complaint.js';
import { KnowledgeArticle, KnowledgeChunk, SelfResolvedEvent } from '../models/knowledge.js';
import { audienceFilter, reindexAllKnowledge, reindexArticle, suggestArticlesForIssue } from '../services/knowledge.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

export const knowledgeRouter = Router();
knowledgeRouter.use(authenticate);

const objectId = z.string().regex(/^[a-f0-9]{24}$/);

knowledgeRouter.get('/articles', asyncHandler(async (req, res) => {
  const query = z.object({
    search: z.string().trim().max(100).default(''),
    group: z.string().trim().max(80).optional(),
    status: z.enum(['DRAFT', 'PUBLISHED', 'ALL']).optional(),
  }).strict().parse(req.query);

  const isEditor = ['ADMIN', 'STAFF'].includes(req.currentUser!.role);
  const filter: Record<string, unknown> = {
    ...audienceFilter(req.currentUser!.role),
    ...(isEditor && query.status === 'ALL'
      ? {}
      : isEditor && query.status
        ? { status: query.status }
        : { status: 'PUBLISHED' }),
  };

  if (query.group) filter.issueGroup = query.group;
  if (query.search) {
    const literal = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { title: { $regex: literal, $options: 'i' } },
      { body: { $regex: literal, $options: 'i' } },
      { tags: { $regex: literal, $options: 'i' } },
    ];
  }

  const articles = await KnowledgeArticle.find(filter).sort({ updatedAt: -1 }).limit(100);
  res.json({ articles });
}));

/** Solution-before-ticket live suggestions while typing title/description. */
knowledgeRouter.get('/suggest', asyncHandler(async (req, res) => {
  const query = z.object({
    q: z.string().trim().max(300).default(''),
    issueTypeId: objectId.optional(),
  }).strict().parse(req.query);
  if (query.q.length < 3 && !query.issueTypeId) {
    res.json({ articles: [] });
    return;
  }
  const articles = await suggestArticlesForIssue(query.q, req.currentUser!.role, query.issueTypeId);
  res.json({ articles });
}));

/** Record self-resolved analytics event when user clicks "Yes, this solved my problem". */
knowledgeRouter.post('/self-resolved', asyncHandler(async (req, res) => {
  const body = z.object({
    articleId: objectId,
    issueTypeId: objectId.optional().nullable(),
    queryText: z.string().trim().max(300).optional().default(''),
  }).strict().parse(req.body);
  await SelfResolvedEvent.create({
    userId: req.currentUser!._id,
    articleId: body.articleId,
    issueTypeId: body.issueTypeId || null,
    queryText: body.queryText,
  });
  await KnowledgeArticle.updateOne({ _id: body.articleId }, { $inc: { helpfulCount: 1 } });
  res.status(201).json({ recorded: true });
}));

knowledgeRouter.get('/articles/:id', asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  const filter = objectId.safeParse(id).success ? { _id: id } : { slug: id };
  const article = await KnowledgeArticle.findOne({ ...filter, ...audienceFilter(req.currentUser!.role) });
  if (!article) throw new ApiError(404, 'Article not found.');
  if (article.status !== 'PUBLISHED' && !['ADMIN', 'STAFF'].includes(req.currentUser!.role)) {
    throw new ApiError(404, 'Article not found.');
  }
  res.json({ article });
}));

knowledgeRouter.post('/articles/:id/feedback', asyncHandler(async (req, res) => {
  const id = objectId.parse(req.params.id);
  const { helpful } = z.object({ helpful: z.boolean() }).strict().parse(req.body);
  const updated = await KnowledgeArticle.findByIdAndUpdate(
    id,
    { $inc: helpful ? { helpfulCount: 1 } : { notHelpfulCount: 1 } },
    { new: true },
  );
  if (!updated) throw new ApiError(404, 'Article not found.');
  res.json({ helpfulCount: updated.helpfulCount, notHelpfulCount: updated.notHelpfulCount });
}));

knowledgeRouter.post('/articles', authorize('ADMIN', 'STAFF'), asyncHandler(async (req, res) => {
  const body = z.object({
    title: z.string().trim().min(4).max(180),
    body: z.string().trim().min(10).max(40000),
    tags: z.array(z.string().trim().max(40)).max(15).optional().default([]),
    issueGroup: z.string().trim().max(80).optional().default('General'),
    issueTypeId: objectId.nullable().optional().default(null),
    audience: z.enum(['STUDENT', 'FACULTY', 'BOTH']).default('BOTH'),
    status: z.enum(['DRAFT', 'PUBLISHED']).default('PUBLISHED'),
  }).strict().parse(req.body);

  const baseSlug = body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const slug = `${baseSlug}-${Date.now().toString(36)}`;
  const article = await KnowledgeArticle.create({
    ...body,
    slug,
    source: 'ADMIN_AUTHORED',
    authorId: req.currentUser!._id,
    authorName: req.currentUser!.name,
  });
  await reindexArticle(article);
  res.status(201).json({ article });
}));

knowledgeRouter.patch('/articles/:id', authorize('ADMIN', 'STAFF'), asyncHandler(async (req, res) => {
  const id = objectId.parse(req.params.id);
  const body = z.object({
    title: z.string().trim().min(4).max(180).optional(),
    body: z.string().trim().min(10).max(40000).optional(),
    tags: z.array(z.string().trim().max(40)).max(15).optional(),
    issueGroup: z.string().trim().max(80).optional(),
    audience: z.enum(['STUDENT', 'FACULTY', 'BOTH']).optional(),
    status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
  }).strict().parse(req.body);

  const article = await KnowledgeArticle.findByIdAndUpdate(
    id,
    { $set: body, $inc: { version: 1 } },
    { new: true },
  );
  if (!article) throw new ApiError(404, 'Article not found.');
  await reindexArticle(article);
  res.json({ article });
}));

/** Upload TXT / MD / PDF / DOCX document into the Knowledge Base and index chunks. */
knowledgeRouter.post('/upload', authorize('ADMIN', 'STAFF'), express.raw({ type: 'multipart/form-data', limit: '10mb' }), asyncHandler(async (req, res) => {
  if (!Buffer.isBuffer(req.body)) throw new ApiError(415, 'Upload a multipart form with a document file.');
  let form: FormData;
  try { form = await new Response(new Uint8Array(req.body), { headers: { 'Content-Type': req.headers['content-type']! } }).formData(); }
  catch { throw new ApiError(400, 'Could not read uploaded form.'); }

  const file = form.get('file');
  if (!file || typeof file === 'string') throw new ApiError(400, 'Attach a .txt, .md, .pdf, or .docx file.');
  const title = String(form.get('title') || file.name.replace(/\.[^.]+$/, '')).trim().slice(0, 180);
  const audience = z.enum(['STUDENT', 'FACULTY', 'BOTH']).default('BOTH').parse(form.get('audience') || 'BOTH');
  const issueGroup = String(form.get('issueGroup') || 'General').trim().slice(0, 80);

  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  let text = '';
  if (ext === 'txt' || ext === 'md') {
    text = buffer.toString('utf8');
  } else if (ext === 'pdf' || ext === 'docx') {
    // Extract readable UTF-8 / ASCII text runs as a zero-dependency fallback
    text = buffer.toString('latin1').replace(/[^\x20-\x7E\n\r]/g, ' ').replace(/\s{3,}/g, '\n').trim();
    if (text.length < 40) throw new ApiError(400, 'Could not extract readable text from this file. Upload a text-based PDF, DOCX, TXT, or Markdown file.');
  } else {
    throw new ApiError(400, 'Supported formats: .txt, .md, .pdf, .docx');
  }

  const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36)}`;
  const article = await KnowledgeArticle.create({
    title: title || 'Uploaded University Document',
    slug,
    body: text.slice(0, 40000),
    tags: [ext, issueGroup.toLowerCase()],
    issueGroup,
    audience,
    status: 'PUBLISHED',
    source: 'UPLOADED_DOCUMENT',
    authorId: req.currentUser!._id,
    authorName: req.currentUser!.name,
  });
  const chunks = await reindexArticle(article);
  res.status(201).json({ article, chunksIndexed: chunks });
}));

/** Admin view of solved issues flagged with "Suggest as FAQ". */
knowledgeRouter.get('/faq-suggestions', authorize('ADMIN'), asyncHandler(async (_req, res) => {
  const suggestions = await Complaint.find({
    'suggestAsFaq.suggested': true,
    'suggestAsFaq.publishedArticleId': null,
    status: { $in: ['SOLVED', 'CLOSED'] },
    isConfidential: { $ne: true },
  }).sort({ 'suggestAsFaq.suggestedAt': -1 }).limit(50);
  res.json({ suggestions });
}));

/** Admin reviews and publishes a redacted FAQ article from a solved issue. */
knowledgeRouter.post('/faq-suggestions/:complaintId/publish', authorize('ADMIN'), asyncHandler(async (req, res) => {
  const body = z.object({
    title: z.string().trim().min(4).max(180),
    body: z.string().trim().min(10).max(40000),
    audience: z.enum(['STUDENT', 'FACULTY', 'BOTH']).default('BOTH'),
    tags: z.array(z.string().trim().max(40)).optional().default(['faq']),
  }).strict().parse(req.body);

  const complaint = await Complaint.findOne({ complaintId: req.params.complaintId });
  if (!complaint) throw new ApiError(404, 'Issue not found.');

  const slug = `${body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Date.now().toString(36)}`;
  const article = await KnowledgeArticle.create({
    title: body.title,
    slug,
    body: body.body,
    tags: body.tags,
    issueTypeId: complaint.issueTypeId,
    issueGroup: complaint.issueGroup || 'General',
    audience: body.audience,
    status: 'PUBLISHED',
    source: 'FROM_RESOLVED_ISSUE',
    sourceComplaintId: complaint._id,
    authorId: req.currentUser!._id,
    authorName: req.currentUser!.name,
  });
  await Complaint.updateOne({ _id: complaint._id }, { $set: { 'suggestAsFaq.publishedArticleId': article._id } });
  await reindexArticle(article);
  res.status(201).json({ article });
}));

knowledgeRouter.get('/index-status', authorize('ADMIN'), asyncHandler(async (_req, res) => {
  const [articles, chunks] = await Promise.all([
    KnowledgeArticle.countDocuments({ status: 'PUBLISHED' }),
    KnowledgeChunk.countDocuments({}),
  ]);
  res.json({ publishedArticles: articles, indexedChunks: chunks });
}));

knowledgeRouter.post('/reindex', authorize('ADMIN'), asyncHandler(async (_req, res) => {
  const result = await reindexAllKnowledge();
  res.json(result);
}));
