import { Queue } from 'bullmq';
import { getRedisClient } from '../config/redis.js';
import { logger } from '../config/logger.js';

export const QUEUE_NAMES = Object.freeze({
  POOL_EXPIRATION: 'pool-expiration',
  PAYMENT_RECONCILIATION: 'payment-reconciliation',
  NOTIFICATIONS: 'notifications',
});

const queues = new Map();

export function initQueues() {
  const connection = getRedisClient();
  if (!connection) {
    logger.info('BullMQ queues not initialized (Redis unavailable)');
    return queues;
  }

  for (const name of Object.values(QUEUE_NAMES)) {
    if (!queues.has(name)) {
      queues.set(
        name,
        new Queue(name, {
          connection,
          defaultJobOptions: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: 500,
            removeOnFail: 1000,
          },
        })
      );
    }
  }
  logger.info('BullMQ queues initialized', { queues: [...queues.keys()] });
  return queues;
}

export function getQueue(name) {
  return queues.get(name) ?? null;
}

export async function closeQueues() {
  for (const queue of queues.values()) {
    await queue.close().catch(() => {});
  }
  queues.clear();
}
