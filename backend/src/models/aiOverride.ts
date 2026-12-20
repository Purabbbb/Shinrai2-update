import mongoose, { Schema } from 'mongoose';

const aiOverrideSchema = new Schema({
  complaintId: { type: String, required: true, index: true },
  aiCategory: { type: String, default: null },
  finalCategory: { type: String, default: null },
  aiUrgency: { type: String, default: null },
  finalPriority: { type: String, default: null },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  actorRole: { type: String, required: true },
  textHash: { type: String, required: true },
  method: { type: String, default: 'rules' },
  createdAt: { type: Date, default: Date.now, index: true },
}, { collection: 'ai_overrides' });

export const AiOverride = mongoose.model('AiOverride', aiOverrideSchema);
