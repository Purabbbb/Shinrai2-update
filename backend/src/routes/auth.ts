import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { authenticate, clearSession, setSession } from '../middleware/auth.js';
import { User, publicUser } from '../models/index.js';
import { hashPassword, verifyPassword } from '../services/password.js';
import { ApiError, asyncHandler } from '../utils/errors.js';

const email = z.string().trim().toLowerCase().max(254).email('Enter a valid email address.');
const password = z.string().min(8, 'Use at least 8 characters.').max(128, 'Use at most 128 characters.')
  .regex(/[a-z]/, 'Include a lowercase letter.').regex(/[A-Z]/, 'Include an uppercase letter.').regex(/[0-9]/, 'Include a number.');
const registerSchema = z.object({ name: z.string().trim().min(2, 'Enter your full name.').max(80), email, password }).strict();
const loginSchema = z.object({ email, password: z.string().min(1).max(128), portal: z.literal('ADMIN').optional() }).strict();
// Keep failed logins comparable in cost even for nonexistent accounts.
const dummyHash = await hashPassword('unused-auth-timing-value');

export const authRouter = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { message: 'Too many sign-in attempts. Please try again in 15 minutes.' } });

authRouter.get('/demo', (_req, res) => {
  // Public configuration never discloses staff credentials or creates a staff session.
  res.json({ enabled: config.demoMode });
});

authRouter.post('/register', limiter, asyncHandler(async (req, res) => {
  const input = registerSchema.parse(req.body);
  if (input.email.endsWith('@shinrai.demo')) throw new ApiError(400, 'This email domain is reserved for demo accounts. Use your own email.');
  const user = await User.create({ name: input.name, email: input.email, passwordHash: await hashPassword(input.password), role: 'CITIZEN' });
  setSession(res, user);
  res.status(201).json({ user: publicUser(user) });
}));

authRouter.post('/login', limiter, asyncHandler(async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await User.findOne({ email: input.email }).select('+passwordHash +sessionVersion');
  const matches = await verifyPassword(input.password, user?.passwordHash || dummyHash);
  if (!user || !matches || !user.active || (!config.demoMode && user.isDemo)) throw new ApiError(401, 'Email or password is incorrect.');
  if (input.portal === 'ADMIN' && user.role !== 'ADMIN') throw new ApiError(403, 'Administrator access is required. Use the regular sign-in for citizen and officer accounts.');
  setSession(res, user);
  res.json({ user: publicUser(user) });
}));

authRouter.get('/me', authenticate, (req, res) => { res.json({ user: publicUser(req.currentUser!) }); });
authRouter.post('/logout', asyncHandler(async (req, res, next) => {
  // An already-expired cookie can always be cleared.
  if (!req.headers.cookie?.includes(`${config.cookieName}=`)) { clearSession(res); res.status(204).end(); return; }
  next();
}), authenticate, asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.currentUser!._id }, { $inc: { sessionVersion: 1 } });
  clearSession(res);
  res.status(204).end();
}));
