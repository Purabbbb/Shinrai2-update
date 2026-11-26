import mongoose, { Schema } from 'mongoose';
export const EXTERNAL_CHANNELS = ['email', 'sms', 'whatsapp'] as const;
export type ExternalChannel = typeof EXTERNAL_CHANNELS[number];
const schema = new Schema({
  notificationId: { type: Schema.Types.ObjectId, ref: 'Notification', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  channel: { type: String, enum: EXTERNAL_CHANNELS, required: true },
  destination: { type: String, required: true, select: false },
  state: { type: String, enum: ['PENDING', 'RUNNING', 'SENT', 'FAILED', 'CANCELLED'], default: 'PENDING' },
  attempts: { type: Number, default: 0 }, nextAttemptAt: { type: Date, default: Date.now },
  leaseUntil: { type: Date, default: null }, token: { type: String, default: null, select: false },
  lastError: { type: String, default: null }, sentAt: { type: Date, default: null },
}, { timestamps: true, collection: 'notification_deliveries' });
schema.index({ notificationId: 1, channel: 1 }, { unique: true });
schema.index({ state: 1, nextAttemptAt: 1, leaseUntil: 1 });
export const NotificationDelivery = mongoose.model('NotificationDelivery', schema);
