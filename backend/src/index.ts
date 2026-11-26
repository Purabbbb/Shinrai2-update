import mongoose from 'mongoose';
import { CommunityComment, CommunityFollow, CommunityReaction } from './models/community.js';
import { createApp } from './app.js';
import { config } from './config.js';
import { universityConfig } from './universityConfig.js';
import { AuthToken, User } from './models/index.js';
import { Complaint, Counter } from './models/complaint.js';
import { KnowledgeArticle, KnowledgeChunk, SelfResolvedEvent } from './models/knowledge.js';
import { LostFoundItem } from './models/lostFound.js';
import { ChatSession, UnansweredQuestion } from './models/chat.js';
import { seedDemoData, seedConfiguration } from './services/seed.js';
import { seedSampleKnowledgeArticles } from './services/knowledge.js';
import { startAnalysisWorker } from './services/intelligence.js';
import { startNotificationWorker } from './services/notifications.js';
import { Notification } from './models/notification.js';
import { NotificationDelivery } from './models/notificationDelivery.js';
import { configureExternalChannels, startExternalNotificationWorker } from './services/externalNotifications.js';

try {
  console.log('Backend: connecting to MongoDB...');
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log('Backend: MongoDB connected. Preparing indexes...');
  await Promise.all([
    User.init(),
    AuthToken.init(),
    Complaint.init(),
    Counter.init(),
    Notification.init(),
    NotificationDelivery.init(),
    CommunityComment.init(),
    CommunityFollow.init(),
    CommunityReaction.init(),
    KnowledgeArticle.init(),
    KnowledgeChunk.init(),
    SelfResolvedEvent.init(),
    LostFoundItem.init(),
    ChatSession.init(),
    UnansweredQuestion.init(),
  ]);
  configureExternalChannels();
  await seedConfiguration();
  if (config.demoMode) {
    console.log('Backend: preparing demo accounts...');
    await seedDemoData();
    await seedSampleKnowledgeArticles();
    console.log('Backend: demo accounts ready.');
  }
  const stopExternalNotifications = startExternalNotificationWorker();
  const stopWorker = startAnalysisWorker();
  const stopNotifications = startNotificationWorker([CommunityComment]);
  const server = createApp().listen(config.port, config.host, () => {
    console.log(`${universityConfig.shortName} Campus Helpdesk API ready at http://localhost:${config.port} · MongoDB connected`);
  });
  server.on('error', async error => { console.error(error.message); await mongoose.disconnect(); process.exit(1); });
  const shutdown = () => {
    stopExternalNotifications();
    stopWorker();
    stopNotifications();
    server.close(() => { void mongoose.disconnect().then(() => process.exit(0)); });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch (error) {
  console.error('Unable to start server:', error instanceof Error ? error.message : error);
  console.error('Run npm run dev for automatic local MongoDB, or configure MONGODB_URI in .env.');
  await mongoose.disconnect();
  process.exit(1);
}
