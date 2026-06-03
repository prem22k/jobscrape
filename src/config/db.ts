import mongoose from 'mongoose';
import { config } from './env.js';

export let isMockDb = false;

export async function connectDatabase(): Promise<void> {
  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(config.mongodbUri);
    console.log('MongoDB successfully connected.');
  } catch (error: any) {
    console.warn('\n================================================================');
    console.warn('WARNING: Local MongoDB connection failed (ECONNREFUSED).');
    console.warn('The pipeline will run using an IN-MEMORY mock database fallback.');
    console.warn('================================================================\n');
    isMockDb = true;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (!isMockDb) {
    await mongoose.disconnect();
    console.log('MongoDB disconnected.');
  } else {
    console.log('In-memory database connection closed.');
  }
}
