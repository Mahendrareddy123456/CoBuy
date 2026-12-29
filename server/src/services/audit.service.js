import { AuditLog } from '../models/index.js';
import { getDatabaseStatus } from '../config/db.js';
import { logger } from '../config/logger.js';

/**
 * Records immutable audit log entries for security-sensitive actions.
 * Never throws to avoid blocking primary error responses if DB writes fail.
 */
export async function recordAuditLog({
  req = null,
  actorId = null,
  actorRole = 'SYSTEM',
  action,
  entityType,
  entityId = '',
  beforeState = null,
  afterState = null,
  metadata = {},
}) {
  const payload = {
    actorId,
    actorRole,
    action,
    entityType,
    entityId: entityId ? String(entityId) : '',
    ipAddress: req?.ip || req?.socket?.remoteAddress || '',
    userAgent: typeof req?.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '',
    requestId: req?.id || '',
    beforeState,
    afterState,
    metadata,
  };

  if (getDatabaseStatus().state !== 'connected' && process.env.NODE_ENV !== 'test') {
    logger.warn('AuditLog skipped (MongoDB disconnected)', { action, entityType });
    return null;
  }

  try {
    return await AuditLog.create(payload);
  } catch (err) {
    logger.error('Failed to write AuditLog', {
      action,
      entityType,
      message: err.message,
    });
    return null;
  }
}
