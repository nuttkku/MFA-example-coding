import { env } from './config/env.js';
import { app } from './app.js';
import { pool } from './config/db.js';
import { redisClient } from './config/redis.js';
import { runMigrations } from './db/migrate.js';
import { seedAdmin, seedTestUser } from './db/seed.js';
import { logger } from './utils/logger.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

// `docker stop` sends SIGTERM: stop accepting connections, let running requests
// finish, then close the pools. Give up after a while so a stuck request can't
// hold the container until Docker kills it.
function shutDownOnSignal(server) {
  let stopping = false;
  const shutDown = (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info(`${signal} received, shutting down`);
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    server.close(async () => {
      try {
        await pool.end();
        if (redisClient) await redisClient.quit();
        process.exit(0);
      } catch (err) {
        logger.error('Error during shutdown', err);
        process.exit(1);
      }
    });
  };
  process.on('SIGTERM', shutDown);
  process.on('SIGINT', shutDown);
}

async function main() {
  await runMigrations();
  await seedAdmin();
  await seedTestUser();

  const server = app.listen(env.PORT, () => {
    logger.info(`Backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
  shutDownOnSignal(server);
}

main().catch((err) => {
  logger.error('Failed to start server', err);
  process.exit(1);
});
