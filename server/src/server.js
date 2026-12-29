import http from 'node:http';
import { createApp } from './app.js';
import { assertProductionConfig, env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { initRedis, closeRedis } from './config/redis.js';
import { initSocketIO } from './sockets/index.js';
import { initQueues, closeQueues } from './queues/index.js';
import { initWorkers, closeWorkers } from './queues/workers.js';

async function bootstrap() {
  assertProductionConfig();
  const app = createApp();
  const httpServer = http.createServer(app);

  initSocketIO(httpServer);

  try {
    await connectDatabase();
  } catch (err) {
    logger.warn('MongoDB connection failed during startup; running in degraded mode', {
      message: err.message,
    });
  }

  await initRedis();
  initQueues();
  initWorkers();

  httpServer.listen(env.PORT, () => {
    logger.info(`${env.APP_NAME} API server listening`, {
      port: env.PORT,
      env: env.NODE_ENV,
      healthUrl: `http://localhost:${env.PORT}/api/v1/health`,
    });
  });

  const shutdown = async (signal) => {
    logger.info(`Received ${signal}; shutting down gracefully`);
    httpServer.close(async () => {
      await closeWorkers();
      await closeQueues();
      await closeRedis();
      await disconnectDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Fatal startup error', { message: err.message, stack: err.stack });
  process.exit(1);
});
