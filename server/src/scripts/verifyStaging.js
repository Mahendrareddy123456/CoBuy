import mongoose from 'mongoose';
import { assertProductionConfig, env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { initRedis, closeRedis, getRedisStatus } from '../config/redis.js';

/**
 * Non-destructive staging infrastructure smoke verification script.
 * Checks env configuration (without printing secret values), MongoDB Atlas
 * replica-set transaction support, and Redis connectivity.
 *
 * Usage:
 *   npm run verify:staging --workspace=server
 */
async function verifyStaging() {
  console.log('=== CoBuy Staging Infrastructure Verification ===');
  console.log('NODE_ENV:', env.NODE_ENV);
  console.log('COOKIE_SAMESITE:', env.COOKIE_SAMESITE, 'COOKIE_SECURE:', env.COOKIE_SECURE);
  console.log('ALLOWED_ORIGINS:', env.ALLOWED_ORIGINS.join(', ') || '(none)');
  console.log('Integrations configured:', env.integrations);

  if (env.isProd) {
    assertProductionConfig();
    console.log('[OK] Production configuration assertions passed');
  }

  if (!env.integrations.mongodbConfigured) {
    console.log('[SKIP] MONGODB_URI not configured — cannot verify Atlas replica set or transactions.');
    process.exitCode = 1;
    return;
  }

  await connectDatabase();
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  console.log('[OK] MongoDB connected. Replica set:', hello.setName || '(STANDALONE — TRANSACTIONS UNSUPPORTED!)');

  if (hello.setName) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await mongoose.connection.db.collection('_staging_tx_probe').findOne({ _id: 'noop' }, { session });
      });
      console.log('[OK] Real MongoDB multi-document transaction verified');
    } finally {
      await session.endSession();
    }
  } else {
    console.error('[FAIL] MongoDB is not a replica set; transactions will fall back!');
    process.exitCode = 1;
  }

  await initRedis();
  console.log('Redis status:', getRedisStatus());

  await closeRedis();
  await disconnectDatabase();
}

verifyStaging().catch(async (err) => {
  console.error('[FAIL]', err.message);
  await closeRedis().catch(() => {});
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
