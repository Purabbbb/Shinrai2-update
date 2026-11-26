import express from 'express';
import { communityRouter } from './routes/community.js';
import helmet from 'helmet';
import mongoose from 'mongoose';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { config, rootDir } from './config.js';
import { authRouter } from './routes/auth.js';
import { portalRouter } from './routes/portal.js';
import { complaintRouter } from './routes/complaints.js';
import { workRouter } from './routes/work.js';
import { adminRouter } from './routes/admin.js';
import { notificationRouter } from './routes/notifications.js';
import { mapRouter } from './routes/map.js';
import { cctvRouter } from './routes/cctv.js';
import { demoRouter } from './routes/demo.js';
import { resolutionRouter } from './routes/resolution.js';
import { teamRouter } from './routes/team.js';
import { ApiError, errorHandler } from './utils/errors.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.production) app.set('trust proxy', 1);
  app.use(helmet({ crossOriginEmbedderPolicy: false, referrerPolicy: { policy: 'strict-origin-when-cross-origin' }, contentSecurityPolicy: {
    directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'], mediaSrc: ["'self'", 'blob:'], upgradeInsecureRequests: config.production ? [] : null },
  } }));
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const allowed = new Set([config.origin, ...(!config.production ? ['http://127.0.0.1:5173', 'http://localhost:4000', 'http://127.0.0.1:4000'] : [])]);
    if (origin && !allowed.has(origin)) return next(new ApiError(403, 'This request origin is not permitted.'));
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.status(204).end(); return;
    }
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  app.get('/api/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({ service: 'shinrai-api', status: connected ? 'ok' : 'unavailable', database: connected ? 'connected' : 'disconnected', phase: config.phase, demoMode: config.demoMode });
  });
  app.use('/api/community', communityRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/notifications', notificationRouter);
  app.use('/api/cctv', cctvRouter);
  app.use('/api/complaints', complaintRouter);
  app.use('/api', workRouter);
  app.use('/api', resolutionRouter);
  app.use('/api', adminRouter);
  app.use('/api', mapRouter);
  app.use('/api', demoRouter);
  app.use('/api', teamRouter);
  app.use('/api', portalRouter);
  app.use('/api', (_req, _res, next) => next(new ApiError(404, 'This API endpoint is not available.')));
  const frontendDir = path.join(rootDir, 'frontend', 'dist');
  if (existsSync(path.join(frontendDir, 'index.html'))) {
    app.use(express.static(frontendDir));
    app.get('*', (_req, res) => { res.sendFile(path.join(frontendDir, 'index.html')); });
  } else {
    app.use((_req, _res, next) => next(new ApiError(404, 'Use the web application at http://localhost:5173.')));
  }
  app.use(errorHandler);
  return app;
}
