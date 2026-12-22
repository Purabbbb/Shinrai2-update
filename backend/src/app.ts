import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { config, rootDir } from './config.js';
import { universityConfig } from './universityConfig.js';
import { communityRouter } from './routes/community.js';
import { authRouter } from './routes/auth.js';
import { portalRouter } from './routes/portal.js';
import { complaintRouter } from './routes/complaints.js';
import { workRouter } from './routes/work.js';
import { adminRouter } from './routes/admin.js';
import { notificationRouter } from './routes/notifications.js';
import { mapRouter } from './routes/map.js';
import { demoRouter } from './routes/demo.js';
import { resolutionRouter } from './routes/resolution.js';
import { teamRouter } from './routes/team.js';
import { knowledgeRouter } from './routes/knowledge.js';
import { lostFoundRouter } from './routes/lostFound.js';
import { chatRouter } from './routes/chat.js';
import { ApiError, errorHandler } from './utils/errors.js';
import { Complaint } from './models/complaint.js';
import { CampusBlock } from './models/campus.js';
import { Department, SlaRule } from './models/index.js';
import { KnowledgeArticle } from './models/knowledge.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.production) app.set('trust proxy', 1);
  app.use(helmet({
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        upgradeInsecureRequests: config.production ? [] : null,
      },
    },
  }));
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
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
      service: 'manavratna-helpdesk-api',
      status: connected ? 'ok' : 'unavailable',
      database: connected ? 'connected' : 'disconnected',
      demoMode: config.demoMode,
    });
  });

  app.get('/api/config/branding', (_req, res) => {
    res.json({
      name: universityConfig.name,
      shortName: universityConfig.shortName,
      tagline: universityConfig.tagline,
      logoPath: universityConfig.logoPath,
      themePrimaryColor: universityConfig.themePrimaryColor,
      themeAccentColor: universityConfig.themeAccentColor,
      allowedEmailDomains: universityConfig.allowedEmailDomains,
      supportEmail: universityConfig.supportEmail,
      crisisHelplines: universityConfig.crisisHelplines,
    });
  });

  let cachedPublicStats: { expiresAt: number; payload: unknown } | null = null;
  app.get('/api/public/stats', async (_req, res) => {
    const now = Date.now();
    if (cachedPublicStats && cachedPublicStats.expiresAt > now) {
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(cachedPublicStats.payload);
      return;
    }
    try {
      const [totalIssues, resolvedIssues, departmentsCount, blocksCount, publishedArticles, slaRules] = await Promise.all([
        Complaint.countDocuments({ parentComplaintId: null }),
        Complaint.countDocuments({ parentComplaintId: null, status: { $in: ['SOLVED', 'CLOSED'] } }),
        Department.countDocuments({ active: true }),
        CampusBlock.countDocuments({ active: true }),
        KnowledgeArticle.countDocuments({ published: true }),
        SlaRule.find().select('priority hours').lean(),
      ]);
      const slaHours = Object.fromEntries(slaRules.map(r => [r.priority, r.hours]));
      const payload = { totalIssues, resolvedIssues, departmentsCount, blocksCount, publishedArticles, slaHours };
      cachedPublicStats = { expiresAt: now + 60_000, payload };
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(payload);
    } catch {
      res.json({ totalIssues: 0, resolvedIssues: 0, departmentsCount: 0, blocksCount: 0, publishedArticles: 0, slaHours: {} });
    }
  });

  app.use('/api/knowledge', knowledgeRouter);
  app.use('/api/lost-found', lostFoundRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/community', communityRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/notifications', notificationRouter);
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
