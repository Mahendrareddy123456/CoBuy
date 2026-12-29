import { getDatabaseStatus } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Notification, User } from '../models/index.js';
import { getQueue, QUEUE_NAMES } from '../queues/index.js';
import { sendSplitNotificationEmail } from './email.service.js';

function clip(value, maxLen) {
  const str = String(value ?? '').trim();
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1)}…`;
}

export function buildPoolPath(pool) {
  const ref = pool?.shareCode || pool?._id;
  return ref ? `/pools/${ref}` : '/my-splits';
}

/**
 * Persists an in-app notification and sends an email (when SMTP is configured).
 * Uses BullMQ when Redis is active, and falls back directly to MongoDB + Nodemailer
 * so notifications always trigger reliably on single-node/free-tier deployments.
 * Never throws so primary pool/payment/order transitions are never disrupted.
 */
export async function dispatchNotification({
  userId,
  type,
  title,
  message,
  email = null,
  name = 'there',
  ctaLabel = 'View Split',
  ctaPath = '/my-splits',
  details = [],
  data = {},
}) {
  if (!userId) return null;

  const safeTitle = clip(title, 140);
  const safeMessage = clip(message, 500);
  const safeData = { ...data, ...(ctaPath ? { ctaPath } : {}) };

  const queue = getQueue(QUEUE_NAMES.NOTIFICATIONS);
  if (queue) {
    try {
      await queue.add('send-notification', {
        userId: String(userId),
        type,
        title: safeTitle,
        message: safeMessage,
        email: email || null,
        name,
        ctaLabel,
        ctaPath,
        details,
        data: safeData,
      });
      return { queued: true };
    } catch (err) {
      logger.warn('Notification queue enqueue failed; falling back to direct dispatch', {
        type,
        userId: String(userId),
        message: err.message,
      });
    }
  }

  if (getDatabaseStatus().state !== 'connected' && process.env.NODE_ENV !== 'test') {
    logger.warn('Notification skipped (MongoDB disconnected)', { type, userId: String(userId) });
    return null;
  }

  let emailDelivered = false;
  if (email && env.integrations.emailConfigured) {
    try {
      const result = await sendSplitNotificationEmail({
        email,
        name,
        title: safeTitle,
        message: safeMessage,
        ctaLabel,
        ctaPath,
        details,
      });
      emailDelivered = Boolean(result?.delivered);
    } catch (err) {
      logger.error('Failed to send notification email', {
        type,
        userId: String(userId),
        message: err.message,
      });
    }
  }

  try {
    const doc = await Notification.create({
      userId,
      type,
      title: safeTitle,
      message: safeMessage,
      data: safeData,
      channel: emailDelivered ? 'BOTH' : 'IN_APP',
    });
    return { queued: false, notification: doc, emailDelivered };
  } catch (err) {
    logger.error('Failed to persist in-app notification', {
      type,
      userId: String(userId),
      message: err.message,
    });
    return null;
  }
}

/**
 * Dispatches in-app + email notifications to a list of unique user IDs.
 * Optional getPersonalization(user) allows per-recipient message/details (e.g., locked share).
 */
export async function notifyUsers({
  userIds,
  excludeUserIds = [],
  type,
  title,
  message,
  ctaLabel = 'View Split',
  ctaPath = '/my-splits',
  details = [],
  data = {},
  getPersonalization = null,
}) {
  if (getDatabaseStatus().state !== 'connected' && process.env.NODE_ENV !== 'test') {
    logger.warn('notifyUsers skipped (MongoDB disconnected)', { type });
    return [];
  }

  const excluded = new Set((excludeUserIds || []).filter(Boolean).map(String));
  const uniqueIds = [...new Set((userIds || []).filter(Boolean).map(String))].filter(
    (id) => !excluded.has(id)
  );
  if (uniqueIds.length === 0) return [];

  let users = [];
  try {
    users = await User.find({ _id: { $in: uniqueIds } })
      .select('name email')
      .lean();
  } catch (err) {
    logger.error('Failed to load notification recipients', { type, message: err.message });
    return [];
  }

  const userMap = new Map(users.map((u) => [String(u._id), u]));

  const results = await Promise.allSettled(
    uniqueIds.map((id) => {
      const user = userMap.get(id) || { _id: id, name: 'there', email: null };
      const custom = typeof getPersonalization === 'function' ? getPersonalization(user) || {} : {};
      return dispatchNotification({
        userId: id,
        type,
        title: custom.title || title,
        message: custom.message || message,
        email: user.email || null,
        name: user.name || 'there',
        ctaLabel: custom.ctaLabel || ctaLabel,
        ctaPath: custom.ctaPath || ctaPath,
        details: custom.details || details,
        data: { ...data, ...(custom.data || {}) },
      });
    })
  );

  return results;
}
