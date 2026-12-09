import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { env } from './config/env.js';
import { errorHandler } from './shared/error-handler.js';
import { setupHealth } from './shared/health.js';

const loggerOptions = {
  level: env.LOG_LEVEL,
  // Defense in depth: never let credentials reach log storage
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.token'],
    censor: '[REDACTED]',
  },
  // Human-readable in dev; raw JSON in prod (for machines to parse)
  ...(!env.isProduction && {
    transport: {
      target: 'pino-pretty',
      options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
    },
  }),
};

export async function buildApp() {
  const app = Fastify({
    logger: loggerOptions,
    requestIdHeader: 'x-request-id', // reuse ID from upstream gateway if present
    genReqId: () => randomUUID(),    // otherwise generate a globally unique one
  });

  app.setErrorHandler(errorHandler);
  setupHealth(app);
  app.setNotFoundHandler((request, reply) =>
    reply.status(404).send({
      error: { code: 'ROUTE_NOT_FOUND', message: `${request.method} ${request.url} not found`, requestId: request.id },
    }),
  );

  // Return the ID so clients/support can quote it in bug reports
  app.addHook('onSend', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });

  app.get('/ping', async (request) => {
    request.log.debug('ping handled'); // request.log auto-includes reqId
    return { pong: true };
  });

  return app;
}