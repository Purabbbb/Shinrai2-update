import mongoose from 'mongoose';
import { z } from 'zod';
import { config } from './config.js';
import { User } from './models/index.js';
import { hashPassword } from './services/password.js';
try {
  const input = z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email().transform(value => value.toLowerCase()), password: z.string().min(12).max(128) }).parse({ name: process.env.ADMIN_NAME, email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  await mongoose.connect(config.mongoUri); await User.init();
  if (await User.exists({ email: input.email })) throw new Error('This email already exists. Existing accounts are never overwritten or promoted by this command.');
  await User.create({ name: input.name, email: input.email, passwordHash: await hashPassword(input.password), role: 'ADMIN', isDemo: false });
  console.log('Administrator created. Sign in through the HTTPS website.');
} catch (error) { console.error(error instanceof z.ZodError ? 'Set ADMIN_NAME, a valid ADMIN_EMAIL and ADMIN_PASSWORD (12–128 characters).' : (error as Error).message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
