import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ACCESS_COOKIE_NAME } from '../utils/cookies.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { Pool, PoolParticipant } from '../models/index.js';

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
  CHAT_MESSAGE: 'chat:message',
});

let ioInstance = null;

function parseCookieHeader(header) {
  const map = {};
  if (typeof header !== 'string' || !header) return map;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const raw = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      map[key] = decodeURIComponent(raw);
    } catch {
      map[key] = raw;
    }
  }
  return map;
}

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

  // Optional handshake authentication so public pool rooms still work
  // while private pool-chat rooms strictly require a verified participant JWT.
  ioInstance.use((socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers?.cookie);
      const token = cookies[ACCESS_COOKIE_NAME] || socket.handshake.auth?.token || '';
      if (token) {
        const payload = verifyAccessToken(token);
        socket.data.userId = String(payload.sub);
        socket.data.role = payload.role;
      }
    } catch {
      socket.data.userId = null;
      socket.data.role = null;
    }
    return next();
  });

  ioInstance.on('connection', (socket) => {
    logger.info('Socket client connected', { socketId: socket.id });

    // Public capacity/status updates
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

    // Private participant-only chat room
    socket.on('pool-chat:subscribe', async (poolId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (typeof poolId !== 'string' || !/^[a-f0-9]{24}$/i.test(poolId)) {
        return reply({ ok: false, error: 'INVALID_POOL_ID' });
      }
      if (!socket.data.userId) {
        return reply({ ok: false, error: 'UNAUTHENTICATED' });
      }
      try {
        const [pool, participant] = await Promise.all([
          Pool.findById(poolId).select('creatorId').lean(),
          PoolParticipant.findOne({
            poolId,
            userId: socket.data.userId,
            status: { $ne: 'CANCELLED' },
          })
            .select('_id')
            .lean(),
        ]);
        const isCreator = pool && String(pool.creatorId) === socket.data.userId;
        if (!pool || (!isCreator && !participant)) {
          return reply({ ok: false, error: 'FORBIDDEN' });
        }
        socket.join(`pool-chat:${poolId}`);
        return reply({ ok: true });
      } catch {
        return reply({ ok: false, error: 'JOIN_FAILED' });
      }
    });

    socket.on('pool-chat:unsubscribe', (poolId) => {
      if (typeof poolId === 'string' && /^[a-f0-9]{24}$/i.test(poolId)) {
        socket.leave(`pool-chat:${poolId}`);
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

export function emitToPoolChat(poolId, eventName, payload) {
  if (!ioInstance) return false;
  ioInstance.to(`pool-chat:${poolId}`).emit(eventName, payload);
  return true;
}
