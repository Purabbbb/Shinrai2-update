import mongoose, { Schema } from 'mongoose';

const citationSchema = new Schema({
  articleId: { type: Schema.Types.ObjectId, ref: 'KnowledgeArticle', default: null },
  title: { type: String, required: true },
  sourceType: { type: String, required: true },
  updatedAt: { type: Date, default: null },
}, { _id: false });

const messageSchema = new Schema({
  role: { type: String, enum: ['user', 'assistant'], required: true },
  content: { type: String, required: true, maxlength: 4000 },
  citations: { type: [citationSchema], default: [] },
  found: { type: Boolean, default: true },
  suggestedIssueType: { type: String, default: null },
  feedback: { type: String, enum: ['UP', 'DOWN', null], default: null },
  createdAt: { type: Date, default: Date.now },
});

const chatSessionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, default: 'Campus Help Chat', maxlength: 140 },
  messages: { type: [messageSchema], default: [] },
}, { timestamps: true, collection: 'chat_sessions' });

chatSessionSchema.index({ userId: 1, updatedAt: -1 });

const unansweredQuestionSchema = new Schema({
  question: { type: String, required: true, maxlength: 1000 },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  userRole: { type: String, required: true },
  resolved: { type: Boolean, default: false },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'unanswered_questions' });

unansweredQuestionSchema.index({ resolved: 1, createdAt: -1 });

export const ChatSession = mongoose.model('ChatSession', chatSessionSchema);
export const UnansweredQuestion = mongoose.model('UnansweredQuestion', unansweredQuestionSchema);
