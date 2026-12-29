import { Worker } from 'bullmq';
import { PAYMENT_STATUSES, POOL_STATUSES } from '@cobuy/shared';
import { getRedisClient } from '../config/redis.js';
import { logger } from '../config/logger.js';
import { InventoryReservation, Notification, Payment, Pool, PoolEvent } from '../models/index.js';
import { sendSplitNotificationEmail } from '../services/email.service.js';
import { QUEUE_NAMES } from './index.js';

const workers = [];

export function initWorkers() {
  const connection = getRedisClient();
  if (!connection) {
    logger.info('BullMQ workers not started (Redis unavailable)');
    return workers;
  }

  // 1. Pool Expiration Worker
  const expirationWorker = new Worker(
    QUEUE_NAMES.POOL_EXPIRATION,
    async (job) => {
      const pool = await Pool.findById(job.data.poolId);
      if (!pool) return;
      if (![POOL_STATUSES.OPEN, POOL_STATUSES.FULL, POOL_STATUSES.AWAITING_PAYMENT].includes(pool.status)) {
        return;
      }
      const prevStatus = pool.status;
      pool.status = POOL_STATUSES.EXPIRED;
      await pool.save();

      await InventoryReservation.updateMany(
        { poolId: pool._id, status: 'RESERVED' },
        { $set: { status: 'EXPIRED' } }
      );
      await PoolEvent.create({
        poolId: pool._id,
        eventType: 'POOL_EXPIRED',
        fromStatus: prevStatus,
        toStatus: POOL_STATUSES.EXPIRED,
      });
    },
    { connection }
  );

  // 2. Payment Reconciliation Worker
  const reconcileWorker = new Worker(
    QUEUE_NAMES.PAYMENT_RECONCILIATION,
    async (job) => {
      const payment = await Payment.findById(job.data.paymentId);
      if (!payment) return;
      if ([PAYMENT_STATUSES.CREATED, PAYMENT_STATUSES.AUTHORIZED].includes(payment.status)) {
        payment.reconciledAt = new Date();
        await payment.save();
      }
    },
    { connection }
  );

  // 3. Notifications Worker
  const notifyWorker = new Worker(
    QUEUE_NAMES.NOTIFICATIONS,
    async (job) => {
      const { userId, type, title, message, email, name, ctaLabel, ctaPath, details, data = {} } =
        job.data;
      let emailDelivered = false;
      if (email) {
        const res = await sendSplitNotificationEmail({
          email,
          name: name || 'there',
          title,
          message,
          ctaLabel,
          ctaPath,
          details,
        });
        emailDelivered = Boolean(res?.delivered);
      }
      await Notification.create({
        userId,
        type,
        title,
        message,
        data,
        channel: emailDelivered ? 'BOTH' : 'IN_APP',
      });
    },
    { connection }
  );

  workers.push(expirationWorker, reconcileWorker, notifyWorker);
  logger.info('BullMQ workers started', { count: workers.length });
  return workers;
}

export async function closeWorkers() {
  for (const worker of workers) {
    await worker.close().catch(() => {});
  }
  workers.length = 0;
}
