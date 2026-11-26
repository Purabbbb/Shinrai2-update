import mongoose, { Schema } from 'mongoose';

export const ROLES = ['CITIZEN', 'OFFICER', 'ADMIN'] as const;
export type Role = typeof ROLES[number];

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLES, default: 'CITIZEN', required: true },
  bio: { type: String, default: '', maxlength: 240 },
  isDemo: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
  // Provision these contacts only after verification/consent in a trusted account service.
  // Public registration/profile serializers never accept or expose these fields.
  notificationChannels: {
    email: { enabled: { type: Boolean, default: false }, address: String, verifiedAt: Date },
    sms: { enabled: { type: Boolean, default: false }, address: String, verifiedAt: Date },
    whatsapp: { enabled: { type: Boolean, default: false }, address: String, verifiedAt: Date },
  },
  sessionVersion: { type: Number, default: 0, select: false },
}, { timestamps: true, collection: 'users' });

const departmentSchema = new Schema({
  name: { type: String, required: true, unique: true },
  code: { type: String, required: true, unique: true },
  categories: [{ type: String, required: true }],
}, { timestamps: true, collection: 'departments' });

const officerSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
  designation: { type: String, default: 'Field Officer' },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'officers' });

const slaRuleSchema = new Schema({
  priority: { type: String, enum: ['HIGH', 'MEDIUM', 'LOW'], required: true, unique: true },
  hours: { type: Number, required: true, min: 1 },
  version: { type: Number, default: 0 },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, collection: 'sla_rules' });

export const User = mongoose.model('User', userSchema);
export const Department = mongoose.model('Department', departmentSchema);
export const Officer = mongoose.model('Officer', officerSchema);
export const SlaRule = mongoose.model('SlaRule', slaRuleSchema);
export type UserDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof userSchema>>;

export function publicUser(user: UserDocument) {
  return {
    id: user._id.toString(), name: user.name, email: user.email,
    role: user.role as Role, isDemo: user.isDemo, createdAt: user.createdAt,
  };
}
