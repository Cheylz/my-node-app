function metricsMiddleware(metrics) {
  return async (ctx, next) => {
    const startedAt = performance.now();
    try {
      await next();
    } finally {
      const route = ctx._matchedRoute || ctx.path;
      metrics.record(ctx.method, route, ctx.status, performance.now() - startedAt);
    }
  };
}

module.exports = metricsMiddleware;
