import mongoose, { Schema } from 'mongoose';

const extraFieldSchema = new Schema({
  key: { type: String, required: true, trim: true, maxlength: 40 },
  label: { type: String, required: true, trim: true, maxlength: 80 },
  type: { type: String, enum: ['text', 'textarea', 'select', 'file'], default: 'text' },
  required: { type: Boolean, default: false },
  placeholder: { type: String, default: '' },
  options: { type: [String], default: [] },
}, { _id: false });

const issueTypeSchema = new Schema({
  name: { type: String, required: true, unique: true, trim: true, maxlength: 100 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  group: { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, default: '', maxlength: 300 },
  defaultDepartmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
  defaultPriority: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH'], default: 'MEDIUM' },
  routingMode: { type: String, enum: ['MENTOR_REVIEW', 'DIRECT', 'HEAD_REVIEW'], default: 'MENTOR_REVIEW' },
  facultyRoutingMode: { type: String, enum: ['DIRECT', 'HEAD_REVIEW'], default: 'DIRECT' },
  slaHours: { type: Number, required: true, min: 1, max: 720, default: 24 },
  locationRequired: { type: Boolean, default: true },
  isConfidential: { type: Boolean, default: false },
  extraFields: { type: [extraFieldSchema], default: [] },
  quickFixChecklist: { type: [String], default: [] },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'issue_types' });

issueTypeSchema.index({ group: 1, active: 1 });

const campusBlockSchema = new Schema({
  name: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
  code: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 20 },
  floors: { type: [String], default: ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor'] },
  description: { type: String, default: '', maxlength: 200 },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'campus_blocks' });

export const IssueType = mongoose.model('IssueType', issueTypeSchema);
export const CampusBlock = mongoose.model('CampusBlock', campusBlockSchema);
export type IssueTypeDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof issueTypeSchema>>;
export type CampusBlockDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof campusBlockSchema>>;
