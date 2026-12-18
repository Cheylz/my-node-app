function loggerMiddleware(logger) {
  return async (ctx, next) => {
    const startedAt = performance.now();
    await next();
    const duration = (performance.now() - startedAt).toFixed(1);
    console.log(
      `[${new Date().toISOString()}] ${ctx.method} ${ctx.originalUrl} -> ${ctx.status} (${duration}ms)`,
    );
    void logger;
  };
}

module.exports = loggerMiddleware;
