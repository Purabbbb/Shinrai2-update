import mongoose, { Schema } from 'mongoose';
import { noticeSchema } from './notification.js';
const incidentSchema = new Schema({
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }, clientRequestId: { type: String, required: true },
  requestHash: { type: String, required: true, select: false }, cameraId: { type: String, required: true },
  location: { label: { type: String, required: true }, latitude: { type: Number, required: true }, longitude: { type: Number, required: true } },
  recordedAt: { type: Date, required: true }, video: { storageKey: String, originalName: String, mimeType: String, size: Number },
  duration: { type: Number, required: true }, frames: { type: [{ time: Number, pixels: String }], default: [], select: false },
  state: { type: String, enum: ['PENDING', 'RUNNING', 'COMPLETE', 'FAILED'], default: 'PENDING' },
  leaseUntil: { type: Date, default: null }, token: { type: String, default: null, select: false }, error: { type: String, default: null },
  result: { type: Schema.Types.Mixed, default: null },
  review: { type: new Schema({ decision: { type: String, enum: ['CONFIRMED', 'DISMISSED'], required: true }, notes: String, at: Date, by: { type: Schema.Types.ObjectId, ref: 'User' }, name: String }, { _id: false }), default: null },
  alertAt: { type: Date, default: null }, alertNotes: { type: String, default: null }, alertByName: { type: String, default: null }, version: { type: Number, default: 0 },
  commands: { type: [{ requestId: String, hash: String }], default: [], select: false },
  notificationOutbox: { type: [noticeSchema], default: [], select: false },
}, { timestamps: true, collection: 'accident_incidents' });
incidentSchema.index({ createdBy: 1, clientRequestId: 1 }, { unique: true });
incidentSchema.index({ state: 1, leaseUntil: 1 });
incidentSchema.index({ createdAt: -1 });
incidentSchema.index({ 'notificationOutbox.deliveredAt': 1 });
export const Incident = mongoose.model('Incident', incidentSchema);
export type IncidentDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof incidentSchema>>;
export function publicIncident(item: IncidentDocument) {
  return { id: item._id.toString(), cameraId: item.cameraId, location: item.location, recordedAt: item.recordedAt, duration: item.duration,
    video: { name: item.video?.originalName, size: item.video?.size, url: `/api/cctv/incidents/${item._id}/video` }, state: item.state, error: item.error, result: item.result,
    review: item.review ? { decision: item.review.decision, notes: item.review.notes, at: item.review.at, name: item.review.name } : null,
    alertAt: item.alertAt, alertNotes: item.alertNotes, alertByName: item.alertByName, version: item.version, createdAt: item.createdAt, updatedAt: item.updatedAt };
}
