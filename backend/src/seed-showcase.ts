import mongoose from 'mongoose';
import { config } from './config.js';
import { seedShowcase } from './services/demoData.js';
try { await mongoose.connect(config.mongoUri); console.log(await seedShowcase()); } catch (error) { console.error((error as Error).message); process.exitCode = 1; } finally { await mongoose.disconnect(); }
