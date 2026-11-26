import mongoose, { Schema } from 'mongoose';

const knowledgeArticleSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  body: { type: String, required: true, maxlength: 40000 },
  tags: { type: [String], default: [] },
  issueTypeId: { type: Schema.Types.ObjectId, ref: 'IssueType', default: null },
  issueGroup: { type: String, default: 'General' },
  audience: { type: String, enum: ['STUDENT', 'FACULTY', 'BOTH'], default: 'BOTH' },
  status: { type: String, enum: ['DRAFT', 'PUBLISHED'], default: 'DRAFT' },
  source: { type: String, enum: ['ADMIN_AUTHORED', 'FROM_RESOLVED_ISSUE', 'UPLOADED_DOCUMENT'], default: 'ADMIN_AUTHORED' },
  sourceComplaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', default: null },
  authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  authorName: { type: String, required: true },
  version: { type: Number, default: 1 },
  helpfulCount: { type: Number, default: 0 },
  notHelpfulCount: { type: Number, default: 0 },
  isSample: { type: Boolean, default: false },
}, { timestamps: true, collection: 'knowledge_articles' });

knowledgeArticleSchema.index({ status: 1, audience: 1, issueGroup: 1 });
knowledgeArticleSchema.index({ title: 'text', body: 'text', tags: 'text' });

const knowledgeChunkSchema = new Schema({
  articleId: { type: Schema.Types.ObjectId, ref: 'KnowledgeArticle', default: null },
  sourceId: { type: String, required: true },
  sourceType: { type: String, enum: ['ARTICLE', 'DOCUMENT', 'FAQ', 'CHECKLIST', 'DEPARTMENT'], default: 'ARTICLE' },
  title: { type: String, required: true },
  body: { type: String, required: true },
  tags: { type: [String], default: [] },
  audience: { type: String, enum: ['STUDENT', 'FACULTY', 'BOTH'], default: 'BOTH' },
  issueGroup: { type: String, default: 'General' },
  embedding: { type: [Number], default: undefined },
  articleUpdatedAt: { type: Date, default: Date.now },
}, { timestamps: true, collection: 'knowledge_chunks' });

knowledgeChunkSchema.index({ sourceId: 1 });
knowledgeChunkSchema.index({ audience: 1, sourceType: 1 });

const selfResolvedEventSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  articleId: { type: Schema.Types.ObjectId, ref: 'KnowledgeArticle', required: true },
  issueTypeId: { type: Schema.Types.ObjectId, ref: 'IssueType', default: null },
  queryText: { type: String, default: '', maxlength: 300 },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'self_resolved_events' });

selfResolvedEventSchema.index({ createdAt: -1 });

export const KnowledgeArticle = mongoose.model('KnowledgeArticle', knowledgeArticleSchema);
export const KnowledgeChunk = mongoose.model('KnowledgeChunk', knowledgeChunkSchema);
export const SelfResolvedEvent = mongoose.model('SelfResolvedEvent', selfResolvedEventSchema);
export type KnowledgeArticleDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof knowledgeArticleSchema>>;
