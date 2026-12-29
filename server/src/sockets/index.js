import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

/**
 * Domain event names shared across server emitters and client listeners.
 */
export const SOCKET_EVENTS = Object.freeze({
  PARTICIPANT_JOINED: 'pool:participant_joined',
  CAPACITY_UPDATED: 'pool:capacity_updated',
  POOL_FULL: 'pool:full',
  POOL_LOCKED: 'pool:locked',
  POOL_CANCELLED: 'pool:cancelled',
  PAYMENT_COMPLETED: 'payment:completed',
  PAYMENT_FAILED: 'payment:failed',
  POOL_CONFIRMED: 'pool:confirmed',
  ORDER_PLACED: 'order:placed',
  DELIVERY_UPDATED: 'fulfillment:delivery_updated',
  TICKET_ISSUED: 'fulfillment:ticket_issued',
});

let ioInstance = null;

export function getIO() {
  return ioInstance;
}

export function initSocketIO(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.ALLOWED_ORIGINS,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  ioInstance.on('connection', (socket) => {
    logger.info('Socket client connected', { socketId: socket.id });

    // Authenticated room joins for user-specific channels will be enforced in Phase 2/10.
    socket.on('pool:subscribe', (poolId) => {
      if (typeof poolId === 'string' && /^[a-f0-9]{24}$/i.test(poolId)) {
        socket.join(`pool:${poolId}`);
      }
    });

    socket.on('pool:unsubscribe', (poolId) => {
      if (typeof poolId === 'string' && /^[a-f0-9]{24}$/i.test(poolId)) {
        socket.leave(`pool:${poolId}`);
      }
    });

    socket.on('disconnect', () => {
      logger.info('Socket client disconnected', { socketId: socket.id });
    });
  });

  return ioInstance;
}

export function emitToPool(poolId, eventName, payload) {
  if (!ioInstance) return false;
  ioInstance.to(`pool:${poolId}`).emit(eventName, payload);
  return true;
}
