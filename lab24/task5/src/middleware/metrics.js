function metricsMiddleware(metrics) {
  return async (ctx, next) => {
    const startedAt = performance.now();
    try {
      await next();
    } finally {
      const route = ctx._matchedRoute || 'unmatched';
      metrics.record(ctx.method, route, ctx.status, (performance.now() - startedAt) / 1000);
    }
  };
}

module.exports = metricsMiddleware;
