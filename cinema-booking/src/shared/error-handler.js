import { AppError } from './errors.js';

const body = (code, message, requestId, details) => ({
  error: { code, message, requestId, ...(details && { details }) },
});

export function errorHandler(error, request, reply) {
  // 1. Errors we threw on purpose → expected, not a bug
  if (error instanceof AppError) {
    request.log.info({ err: error }, 'operational error');
    return reply.status(error.statusCode)
      .send(body(error.code, error.message, request.id, error.details));
  }

  // 2. Fastify schema validation failures (we'll use these from Phase 4)
  if (error.validation) {
    return reply.status(400)
      .send(body('VALIDATION_ERROR', 'Invalid request', request.id, error.validation));
  }

  // 3. Other client errors from Fastify itself (bad JSON, payload too large…)
  if (error.statusCode >= 400 && error.statusCode < 500) {
    return reply.status(error.statusCode)
      .send(body(error.code ?? 'BAD_REQUEST', error.message, request.id));
  }

  // 4. Anything else is a BUG: log everything, reveal nothing
  request.log.error({ err: error }, 'unhandled error');
  return reply.status(500)
    .send(body('INTERNAL_ERROR', 'Something went wrong', request.id));
}