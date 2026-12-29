import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

let isListenersAttached = false;

export function getDatabaseStatus() {
  const stateMap = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return {
    state: stateMap[mongoose.connection.readyState] ?? 'unknown',
    readyState: mongoose.connection.readyState,
    configured: env.integrations.mongodbConfigured,
  };
}

export async function connectDatabase() {
  if (!env.MONGODB_URI) {
    logger.warn('MONGODB_URI is not set; starting API in degraded Phase 1 mode (DB disconnected)');
    return false;
  }

  if (!isListenersAttached) {
    mongoose.connection.on('connected', () => {
      logger.info('MongoDB connected');
    });
    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
    });
    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB connection error', { name: err.name, message: err.message });
    });
    isListenersAttached = true;
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 20,
  });
  return true;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
