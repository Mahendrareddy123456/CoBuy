import {
  InventoryReservation,
  Pool,
  PoolEvent,
  PoolMessage,
  PoolParticipant,
} from '../models/index.js';
import { logger } from '../config/logger.js';
import { recordAuditLog } from './audit.service.js';
import { emitToPool, SOCKET_EVENTS } from '../sockets/index.js';
import { withSession } from '../utils/transaction.js';

/**
 * Removes a split (Pool + its PoolParticipant, PoolEvent, and InventoryReservation records)
 * while preserving financial/order records (Order, OrderItem, Fulfillment, Payment, Refund)
 * and recording an immutable AuditLog snapshot.
 */
export async function removePoolCascade({
  pool,
  req = null,
  actorId = null,
  actorRole = 'SYSTEM',
  action = 'ADMIN_POOL_REMOVED',
  metadata = {},
  session = null,
}) {
  if (!pool) return null;

  const beforeState = {
    poolId: String(pool._id),
    shareCode: pool.shareCode,
    title: pool.title,
    retailer: pool.retailer,
    city: pool.city,
    categorySlug: pool.categorySlug,
    status: pool.status,
    creatorId: pool.creatorId ? String(pool.creatorId) : null,
    currentParticipants: pool.currentParticipants,
    maxParticipants: pool.maxParticipants,
  };

  await Promise.all([
    withSession(InventoryReservation.deleteMany({ poolId: pool._id }), session),
    withSession(PoolParticipant.deleteMany({ poolId: pool._id }), session),
    withSession(PoolEvent.deleteMany({ poolId: pool._id }), session),
    withSession(PoolMessage.deleteMany({ poolId: pool._id }), session),
  ]);

  await withSession(Pool.deleteOne({ _id: pool._id }), session);

  await recordAuditLog({
    req,
    actorId,
    actorRole,
    action,
    entityType: 'Pool',
    entityId: pool._id,
    beforeState,
    metadata,
  });

  try {
    emitToPool(String(pool._id), SOCKET_EVENTS.POOL_CANCELLED, {
      poolId: String(pool._id),
      removed: true,
      reason: action,
    });
  } catch (err) {
    logger.warn('Failed to emit pool removal socket event', {
      poolId: String(pool._id),
      message: err.message,
    });
  }

  return beforeState;
}
