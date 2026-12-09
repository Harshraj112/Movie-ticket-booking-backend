import { env } from './config/env.js';
import { buildApp } from './app.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;
const app = await buildApp();
let closing = false;

async function shutdown(reason, exitCode = 0) {
  if (closing) return;            // signals can arrive twice; shut down once
  closing = true;
  app.log.info({ reason }, 'graceful shutdown started');
  app.health.markShuttingDown();  // readiness → 503, LB drains us

  setTimeout(() => {
    app.log.error('shutdown timed out — forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();

  try {
    await app.close();            // stop accepting, finish in-flight, run onClose hooks
    app.log.info('shutdown complete');
  } catch (err) {
    app.log.error({ err }, 'error during shutdown');
    exitCode = 1;
  }
  process.exit(exitCode);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => { app.log.fatal({ err }, 'unhandledRejection'); shutdown('unhandledRejection', 1); });
process.on('uncaughtException', (err) => { app.log.fatal({ err }, 'uncaughtException'); shutdown('uncaughtException', 1); });

try {
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (err) {
  app.log.fatal({ err }, 'failed to start server');
  process.exit(1);
}