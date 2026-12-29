import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

let redisClient = null;
let redisStatus = 'disabled';

export function getRedisStatus() {
  return {
    enabled: env.REDIS_ENABLED,
    configured: env.integrations.redisConfigured,
    state: redisStatus,
  };
}

export function getRedisClient() {
  return redisClient;
}

export async function initRedis() {
  if (!env.REDIS_ENABLED || !env.REDIS_URL) {
    redisStatus = 'disabled';
    logger.info('Redis disabled or REDIS_URL missing; background queues operating in standby mode');
    return null;
  }

  redisClient = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: true,
    lazyConnect: true,
  });

  redisClient.on('ready', () => {
    redisStatus = 'connected';
    logger.info('Redis ready');
  });
  redisClient.on('close', () => {
    redisStatus = 'disconnected';
  });
  redisClient.on('error', (err) => {
    redisStatus = 'error';
    logger.error('Redis error', { message: err.message });
  });

  try {
    await redisClient.connect();
    return redisClient;
  } catch (err) {
    redisStatus = 'error';
    logger.warn('Could not connect to Redis; continuing without queues', { message: err.message });
    return null;
  }
}

export async function closeRedis() {
  if (redisClient) {
    await redisClient.quit().catch(() => redisClient.disconnect());
    redisClient = null;
    redisStatus = 'disconnected';
  }
}
