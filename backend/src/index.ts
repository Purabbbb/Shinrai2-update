import mongoose from 'mongoose';
import { CommunityComment, CommunityFollow, CommunityReaction } from './models/community.js';
import { createApp } from './app.js';
import { config } from './config.js';
import { User } from './models/index.js';
import { Complaint, Counter } from './models/complaint.js';
import { seedDemoData, seedConfiguration } from './services/seed.js';
import { startAnalysisWorker } from './services/intelligence.js';
import { startNotificationWorker } from './services/notifications.js';
import { startVideoWorker } from './services/cctv.js';
import { Notification } from './models/notification.js';
import { NotificationDelivery } from './models/notificationDelivery.js';
import { configureExternalChannels, startExternalNotificationWorker } from './services/externalNotifications.js';
import { Incident } from './models/incident.js';

try {
  console.log('Backend: connecting to MongoDB...');
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log('Backend: MongoDB connected. Preparing indexes...');
  await Promise.all([User.init(), Complaint.init(), Counter.init(), Notification.init(), Incident.init(), NotificationDelivery.init(), CommunityComment.init(), CommunityFollow.init(), CommunityReaction.init()]);
  configureExternalChannels();
  await seedConfiguration();
  if (config.demoMode) {
    console.log('Backend: preparing demo accounts...');
    await seedDemoData();
    console.log('Backend: demo accounts ready.');
  }
  const stopExternalNotifications = startExternalNotificationWorker();
  const stopWorker = startAnalysisWorker();
  const stopNotifications = startNotificationWorker([Incident, CommunityComment]); const stopVideos = startVideoWorker();
  const server = createApp().listen(config.port, config.host, () => {
    console.log(`SHINRAI API ready at http://localhost:${config.port} · MongoDB connected · Phase ${config.phase}`);
  });
  server.on('error', async error => { console.error(error.message); await mongoose.disconnect(); process.exit(1); });
  const shutdown = () => { stopExternalNotifications(); stopWorker(); stopNotifications(); stopVideos(); server.close(() => { void mongoose.disconnect().then(() => process.exit(0)); }); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch (error) {
  console.error('Unable to start SHINRAI:', error instanceof Error ? error.message : error);
  console.error('Run npm run dev for automatic local MongoDB, or configure MONGODB_URI in .env.');
  await mongoose.disconnect();
  process.exit(1);
}
