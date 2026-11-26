import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const rootDir = fileURLToPath(new URL('../../', import.meta.url));
if (existsSync(path.join(rootDir, '.env'))) loadEnvFile(path.join(rootDir, '.env'));
const production = process.env.NODE_ENV === 'production';

function getSecret(): string {
  if (process.env.JWT_SECRET) {
    if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters.');
    return process.env.JWT_SECRET;
  }
  if (production) throw new Error('JWT_SECRET is required in production.');
  const directory = path.join(rootDir, '.data');
  const secretPath = path.join(directory, 'jwt-secret');
  mkdirSync(directory, { recursive: true });
  if (!existsSync(secretPath)) {
    try { writeFileSync(secretPath, randomBytes(48).toString('hex'), { flag: 'wx', mode: 0o600 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  }
  return readFileSync(secretPath, 'utf8').trim();
}

if (production && !process.env.MONGODB_URI) throw new Error('MONGODB_URI is required in production.');
function isHttpsOrigin(value: string | undefined) {
  try { const url = new URL(value || ''); return url.protocol === 'https:' && url.origin === value; } catch { return false; }
}
if (production && !isHttpsOrigin(process.env.FRONTEND_ORIGIN)) throw new Error('FRONTEND_ORIGIN must be the exact HTTPS origin in production.');

export const config = {
  phase: 9,
  host: process.env.HOST || '127.0.0.1',
  production,
  port: Number(process.env.PORT || 4000),
  origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  mongoUri: process.env.MONGODB_URI || `mongodb://127.0.0.1:${process.env.LOCAL_MONGO_PORT || 27018}/shinrai`,
  jwtSecret: getSecret(),
  demoMode: process.env.DEMO_MODE === 'true' || (!production && process.env.DEMO_MODE !== 'false'),
  demoPassword: process.env.DEMO_PASSWORD || 'Shinrai@123',
  cookieName: 'shinrai_session',
  sessionDurationMs: 8 * 60 * 60 * 1000,
  uploadDir: process.env.UPLOAD_DIR || path.join(rootDir, 'uploads'),
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
};
