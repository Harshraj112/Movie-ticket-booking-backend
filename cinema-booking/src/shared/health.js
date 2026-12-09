const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms).unref()),
  ]);

export function setupHealth(app) {
  const checks = new Map(); // name → async fn that throws if unhealthy
  let shuttingDown = false;

  app.decorate('health', {
    addCheck: (name, fn) => checks.set(name, fn), // Postgres/Redis register here later
    markShuttingDown: () => { shuttingDown = true; },
  });

  // Liveness: NO dependency checks — only "is the event loop responding?"
  app.get('/health/live', { logLevel: 'warn' }, async () => ({ status: 'ok' }));

  // Readiness: can this instance serve real traffic right now?
  app.get('/health/ready', { logLevel: 'warn' }, async (request, reply) => {
    if (shuttingDown) return reply.status(503).send({ status: 'shutting_down' });

    const results = await Promise.all([...checks].map(async ([name, check]) => {
      try { await withTimeout(check(), 1000); return [name, 'ok']; }
      catch (err) { request.log.warn({ err, check: name }, 'readiness check failed'); return [name, 'fail']; }
    }));

    const ok = results.every(([, status]) => status === 'ok');
    return reply.status(ok ? 200 : 503)
      .send({ status: ok ? 'ok' : 'unavailable', checks: Object.fromEntries(results) });
  });
}