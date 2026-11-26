import mongoose, { Schema } from 'mongoose';

// Optional event snapshot, shared with the existing outbox. Older notices remain valid.
const complaintContextSchema = new Schema({
  complaintId: String, title: String, category: String, locationLabel: String,
  citizenName: String, reportedAt: Date, status: String, departmentName: String,
  officerName: String, resolvedByName: String, resolvedAt: Date, resolutionMethod: String,
}, { _id: false });

// Embedded in the source record: creating an event and its delivery intent is one write.
export const deliverySchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  path: { type: String, required: true },
  // Private notes only accompany recipients authorized for the original work record.
  resolutionSummary: { type: String, maxlength: 240 },
}, { _id: false });
export const noticeSchema = new Schema({
  key: { type: String, required: true }, title: { type: String, required: true }, message: { type: String, required: true },
  type: { type: String, required: true }, recipients: { type: [deliverySchema], default: [] },
  complaint: { type: complaintContextSchema, default: undefined },
  createdAt: { type: Date, default: Date.now }, deliveredAt: { type: Date, default: null },
}, { _id: false });
const notificationSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, key: { type: String, required: true },
  type: { type: String, required: true }, title: { type: String, required: true }, message: { type: String, required: true },
  path: { type: String, required: true }, createdAt: { type: Date, required: true }, readAt: { type: Date, default: null },
  complaint: { type: complaintContextSchema, default: undefined },
  resolutionSummary: { type: String, maxlength: 240 },
}, { collection: 'notifications' });
notificationSchema.index({ userId: 1, key: 1 }, { unique: true });
notificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
export const Notification = mongoose.model('Notification', notificationSchema);
