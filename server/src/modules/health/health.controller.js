import { env } from '../../config/env.js';
import { getDatabaseStatus } from '../../config/db.js';
import { getRedisStatus } from '../../config/redis.js';

export function getHealth(_req, res) {
  const db = getDatabaseStatus();
  const redis = getRedisStatus();

  res.status(200).json({
    success: true,
    service: `${env.APP_NAME.toLowerCase()}-api`,
    version: '1.0.0',
    phase: 11,
    environment: env.NODE_ENV,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    dependencies: {
      mongodb: db,
      redis,
      razorpay: { configured: env.integrations.razorpayConfigured },
      cloudinary: { configured: env.integrations.cloudinaryConfigured },
      googleOAuth: { configured: env.integrations.googleOAuthConfigured },
      email: {
        configured: env.integrations.emailConfigured,
        provider: env.integrations.emailProvider,
      },
      smtp: { configured: env.integrations.smtpConfigured },
    },
  });
}

export function getReadiness(_req, res) {
  const db = getDatabaseStatus();
  const ready = db.state === 'connected';
  res.status(ready ? 200 : 503).json({
    success: ready,
    ready,
    mongodb: db.state,
  });
}
