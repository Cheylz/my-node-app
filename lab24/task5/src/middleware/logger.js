function loggerMiddleware(logger) {
  return async (ctx, next) => {
    const startedAt = performance.now();
    await next();
    const durationMs = Number((performance.now() - startedAt).toFixed(2));
    logger.info('HTTP запрос', {
      method: ctx.method,
      path: ctx.path,
      status: ctx.status,
      durationMs,
    });
  };
}

module.exports = loggerMiddleware;
