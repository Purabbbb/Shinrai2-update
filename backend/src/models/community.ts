import mongoose, { Schema } from 'mongoose';
import { noticeSchema } from './notification.js';
const commentSchema = new Schema({
  complaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  parentId: { type: Schema.Types.ObjectId, ref: 'CommunityComment', default: null },
  depth: { type: Number, default: 0 },
  body: { type: String, required: true, maxlength: 2000 },
  clientRequestId: { type: String, required: true },
  requestHash: { type: String, required: true, select: false },
  notificationOutbox: { type: [noticeSchema], default: [], select: false },
}, { timestamps: true, collection: 'community_comments' });
commentSchema.index({ userId: 1, clientRequestId: 1 }, { unique: true });
commentSchema.index({ complaintId: 1, createdAt: -1, _id: -1 });
commentSchema.index({ userId: 1, createdAt: -1 });
commentSchema.index({ parentId: 1 });
commentSchema.index({ 'notificationOutbox.deliveredAt': 1 });
export const CommunityComment = mongoose.model('CommunityComment', commentSchema);
const reactionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  targetId: { type: Schema.Types.ObjectId, required: true },
  targetType: { type: String, enum: ['REPORT', 'COMMENT'], required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'community_reactions' });
reactionSchema.index({ userId: 1, targetType: 1, targetId: 1 }, { unique: true });
reactionSchema.index({ targetType: 1, targetId: 1, active: 1 });
export const CommunityReaction = mongoose.model('CommunityReaction', reactionSchema);
const followSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  complaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'community_follows' });
followSchema.index({ userId: 1, complaintId: 1 }, { unique: true });
followSchema.index({ complaintId: 1, active: 1 });
export const CommunityFollow = mongoose.model('CommunityFollow', followSchema);
