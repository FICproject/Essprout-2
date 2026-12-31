import mongoose from 'mongoose';
import { env } from '../../config/env.js';

export async function connectDatabase(): Promise<boolean> {
  mongoose.set('strictQuery', true);
  mongoose.set('bufferCommands', false);
  if (!env.MONGODB_URI) {
    console.warn('[AI Studio] MONGODB_URI not set — database offline, API will return fallback responses');
    return false;
  }
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    console.log('Connected to MongoDB');
    return true;
  } catch (err) {
    console.warn('MongoDB not connected — some features may not work', err instanceof Error ? err.message : err);
    return false;
  }
}
