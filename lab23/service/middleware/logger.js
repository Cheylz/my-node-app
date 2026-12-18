function loggerMiddleware(logger) {
  return async (ctx, next) => {
    const startedAt = performance.now();
    await next();
    const duration = (performance.now() - startedAt).toFixed(1);
    logger.request(`${ctx.method} ${ctx.originalUrl} -> ${ctx.status} (${duration}ms)`);
  };
}

module.exports = loggerMiddleware;
