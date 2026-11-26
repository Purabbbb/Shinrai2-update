import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { authenticate, clearSession, setSession } from '../middleware/auth.js';
import { AuthToken, User, publicUser } from '../models/index.js';
import { generateToken, hashToken, sendTransactionalEmail } from '../services/mailer.js';
import { hashPassword, verifyPassword } from '../services/password.js';
import { isAllowedUniversityEmail, universityConfig } from '../universityConfig.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

const emailField = z.string().trim().toLowerCase().max(254).email('Enter a valid university email address.');
const passwordField = z.string().min(8, 'Use at least 8 characters.').max(128, 'Use at most 128 characters.')
  .regex(/[a-z]/, 'Include a lowercase letter.').regex(/[A-Z]/, 'Include an uppercase letter.').regex(/[0-9]/, 'Include a number.');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(80),
  email: emailField,
  password: passwordField,
  accountType: z.enum(['STUDENT', 'FACULTY']).default('STUDENT'),
  // Student fields
  enrollmentNumber: z.string().trim().max(40).optional(),
  program: z.string().trim().max(80).optional(),
  year: z.string().trim().max(24).optional(),
  department: z.string().trim().max(100).optional(),
  hostelOrDayScholar: z.enum(['HOSTEL', 'DAY_SCHOLAR']).optional(),
  // Faculty fields
  employeeId: z.string().trim().max(40).optional(),
  designation: z.string().trim().max(80).optional(),
}).strict();

const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1).max(128),
  portal: z.literal('ADMIN').optional(),
}).strict();

const dummyHash = await hashPassword('unused-auth-timing-value');
const requireVerification = process.env.REQUIRE_EMAIL_VERIFICATION === 'true';

export const authRouter = Router();
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many sign-in attempts. Please try again in 15 minutes.' },
});

authRouter.get('/demo', (_req, res) => {
  res.json({ enabled: config.demoMode });
});

authRouter.post('/register', limiter, asyncHandler(async (req, res) => {
  const input = registerSchema.parse(req.body);
  if (input.email.endsWith(`@${universityConfig.demoEmailDomain}`)) {
    throw new ApiError(400, 'This email domain is reserved for demo accounts. Use your university email.');
  }
  if (!isAllowedUniversityEmail(input.email, false)) {
    throw new ApiError(400, `Registration is restricted to ${universityConfig.name} email addresses (${universityConfig.allowedEmailDomains.map(d => `@${d}`).join(', ')}).`);
  }

  const existing = await User.exists({ email: input.email });
  if (existing) throw new ApiError(409, 'An account with this university email already exists.');

  const { raw, hash } = generateToken();
  const user = await User.create({
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    role: input.accountType,
    emailVerified: !requireVerification,
    emailVerifiedAt: !requireVerification ? new Date() : null,
    ...(input.accountType === 'STUDENT'
      ? {
          enrollmentNumber: input.enrollmentNumber || null,
          program: input.program || null,
          year: input.year || null,
          department: input.department || null,
          hostelOrDayScholar: input.hostelOrDayScholar || null,
        }
      : {
          employeeId: input.employeeId || null,
          department: input.department || null,
          designation: input.designation || 'Faculty',
        }),
  });

  await AuthToken.create({
    userId: user._id,
    tokenHash: hash,
    type: 'VERIFY_EMAIL',
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  const verifyUrl = `${config.origin}/verify-email?token=${raw}`;
  await sendTransactionalEmail({
    to: user.email,
    subject: `Verify your ${universityConfig.shortName} Helpdesk account`,
    text: `Welcome to ${universityConfig.name} Campus Helpdesk.\nVerify your email by opening: ${verifyUrl}`,
  });

  if (!requireVerification) setSession(res, user);
  res.status(201).json({
    user: publicUser(user),
    verificationRequired: requireVerification,
    ...(!config.production ? { devVerificationToken: raw } : {}),
  });
}));

authRouter.post('/verify-email', limiter, asyncHandler(async (req, res) => {
  const { token } = z.object({ token: z.string().min(16).max(200) }).strict().parse(req.body);
  const record = await AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(token), type: 'VERIFY_EMAIL', usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { new: true },
  );
  if (!record) throw new ApiError(400, 'This verification link is invalid or has expired.');
  const user = await User.findByIdAndUpdate(record.userId, { $set: { emailVerified: true, emailVerifiedAt: new Date() } }, { new: true });
  if (!user) throw new ApiError(404, 'Account not found.');
  setSession(res, user);
  res.json({ verified: true, user: publicUser(user) });
}));

authRouter.post('/resend-verification', limiter, asyncHandler(async (req, res) => {
  const { email } = z.object({ email: emailField }).strict().parse(req.body);
  const user = await User.findOne({ email, active: true });
  if (user && !user.emailVerified) {
    const { raw, hash } = generateToken();
    await AuthToken.create({ userId: user._id, tokenHash: hash, type: 'VERIFY_EMAIL', expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
    await sendTransactionalEmail({
      to: user.email,
      subject: `Verify your ${universityConfig.shortName} Helpdesk account`,
      text: `Verify your email: ${config.origin}/verify-email?token=${raw}`,
    });
    res.json({ sent: true, ...(!config.production ? { devVerificationToken: raw } : {}) });
    return;
  }
  res.json({ sent: true });
}));

authRouter.post('/forgot-password', limiter, asyncHandler(async (req, res) => {
  const { email } = z.object({ email: emailField }).strict().parse(req.body);
  const user = await User.findOne({ email, active: true, isDemo: false });
  if (user) {
    const { raw, hash } = generateToken();
    await AuthToken.create({ userId: user._id, tokenHash: hash, type: 'RESET_PASSWORD', expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
    await sendTransactionalEmail({
      to: user.email,
      subject: `${universityConfig.shortName} Helpdesk password reset`,
      text: `Reset your password within 1 hour: ${config.origin}/reset-password?token=${raw}`,
    });
    res.json({ sent: true, ...(!config.production ? { devResetToken: raw } : {}) });
    return;
  }
  res.json({ sent: true });
}));

authRouter.post('/reset-password', limiter, asyncHandler(async (req, res) => {
  const input = z.object({ token: z.string().min(16).max(200), password: passwordField }).strict().parse(req.body);
  const record = await AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(input.token), type: 'RESET_PASSWORD', usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { new: true },
  );
  if (!record) throw new ApiError(400, 'This password reset link is invalid or has expired.');
  const user = await User.findByIdAndUpdate(
    record.userId,
    { $set: { passwordHash: await hashPassword(input.password) }, $inc: { sessionVersion: 1 } },
    { new: true },
  );
  if (!user) throw new ApiError(404, 'Account not found.');
  res.json({ reset: true });
}));

authRouter.post('/login', limiter, asyncHandler(async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await User.findOne({ email: input.email }).select('+passwordHash +sessionVersion');
  const matches = await verifyPassword(input.password, user?.passwordHash || dummyHash);
  if (!user || !matches || !user.active || (!config.demoMode && user.isDemo)) {
    throw new ApiError(401, 'Email or password is incorrect.');
  }
  if (requireVerification && !user.emailVerified && !user.isDemo) {
    throw new ApiError(403, 'Please verify your university email before signing in.');
  }
  if (input.portal === 'ADMIN' && user.role !== 'ADMIN') {
    throw new ApiError(403, 'Administrator access is required. Use the regular sign-in for student, faculty, mentor, and staff accounts.');
  }
  setSession(res, user);
  res.json({ user: publicUser(user) });
}));

authRouter.get('/me', authenticate, (req, res) => {
  res.json({ user: publicUser(req.currentUser!) });
});

authRouter.post('/logout', asyncHandler(async (req, res, next) => {
  if (!req.headers.cookie?.includes(`${config.cookieName}=`)) { clearSession(res); res.status(204).end(); return; }
  next();
}), authenticate, asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.currentUser!._id }, { $inc: { sessionVersion: 1 } });
  clearSession(res);
  res.status(204).end();
}));
