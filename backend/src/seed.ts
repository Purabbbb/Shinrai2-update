import mongoose from 'mongoose';
import { config } from './config.js';
import { seedDemoData } from './services/seed.js';

try {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log('Demo seed complete:', await seedDemoData());
  console.log('Existing accounts, passwords, and configuration were preserved.');
} catch (error) {
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
