import mongoose, { Schema } from 'mongoose';

export const ROLES = ['STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'] as const;
export type Role = typeof ROLES[number];

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLES, default: 'STUDENT', required: true },
  bio: { type: String, default: '', maxlength: 240 },
  isDemo: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
  emailVerified: { type: Boolean, default: false },
  emailVerifiedAt: { type: Date, default: null },
  // Student-specific academic & mentor mapping fields
  enrollmentNumber: { type: String, trim: true, maxlength: 40, default: null },
  program: { type: String, trim: true, maxlength: 80, default: null },
  year: { type: String, trim: true, maxlength: 24, default: null },
  department: { type: String, trim: true, maxlength: 100, default: null },
  hostelOrDayScholar: { type: String, enum: ['HOSTEL', 'DAY_SCHOLAR', null], default: null },
  mentorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  // Faculty / Mentor / Staff fields
  employeeId: { type: String, trim: true, maxlength: 40, default: null },
  designation: { type: String, trim: true, maxlength: 80, default: null },
  // Provision these contacts only after verification/consent in a trusted account service.
  notificationChannels: {
    email: { enabled: { type: Boolean, default: false }, address: String, verifiedAt: Date },
    sms: { enabled: { type: Boolean, default: false }, address: String, verifiedAt: Date },
    whatsapp: { enabled: { type: Boolean, default: false }, address: String, verifiedAt: Date },
  },
  sessionVersion: { type: Number, default: 0, select: false },
}, { timestamps: true, collection: 'users' });

userSchema.index({ role: 1, active: 1 });
userSchema.index({ mentorId: 1 });

const departmentSchema = new Schema({
  name: { type: String, required: true, unique: true },
  code: { type: String, required: true, unique: true },
  categories: [{ type: String, required: true }],
  contactEmail: { type: String, default: '' },
  contactPhone: { type: String, default: '' },
  officeLocation: { type: String, default: '' },
  officeHours: { type: String, default: 'Mon-Fri 9:00 AM - 5:00 PM' },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'departments' });

// Reuses the existing 'officers' collection for Department Staff & Department Heads.
const officerSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
  designation: { type: String, default: 'Department Staff' },
  isDepartmentHead: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'officers' });

const slaRuleSchema = new Schema({
  priority: { type: String, enum: ['HIGH', 'MEDIUM', 'LOW'], required: true, unique: true },
  hours: { type: Number, required: true, min: 1 },
  version: { type: Number, default: 0 },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true, collection: 'sla_rules' });

const authTokenSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  tokenHash: { type: String, required: true, unique: true },
  type: { type: String, enum: ['VERIFY_EMAIL', 'RESET_PASSWORD'], required: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
}, { timestamps: true, collection: 'auth_tokens' });

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
authTokenSchema.index({ userId: 1, type: 1 });

export const User = mongoose.model('User', userSchema);
export const Department = mongoose.model('Department', departmentSchema);
export const Officer = mongoose.model('Officer', officerSchema);
export const SlaRule = mongoose.model('SlaRule', slaRuleSchema);
export const AuthToken = mongoose.model('AuthToken', authTokenSchema);
export type UserDocument = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof userSchema>>;

export function publicUser(user: UserDocument) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role as Role,
    isDemo: user.isDemo,
    emailVerified: !!user.emailVerified,
    enrollmentNumber: user.enrollmentNumber ?? null,
    program: user.program ?? null,
    year: user.year ?? null,
    department: user.department ?? null,
    hostelOrDayScholar: user.hostelOrDayScholar ?? null,
    mentorId: user.mentorId ? user.mentorId.toString() : null,
    employeeId: user.employeeId ?? null,
    designation: user.designation ?? null,
    createdAt: user.createdAt,
  };
}
