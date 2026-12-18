function cacheMiddleware(cache) {
  return async (ctx, next) => {
    if (!ctx.path.startsWith('/api/students')) {
      await next();
      return;
    }

    if (ctx.method !== 'GET') {
      await next();
      if (ctx.status < 400) {
        cache.clear();
      }
      return;
    }

    const key = ctx.querystring ? `${ctx.path}?${ctx.querystring}` : ctx.path;
    const cached = cache.get(key);
    if (cached !== undefined) {
      ctx.set('X-Cache', 'HIT');
      ctx.body = cached;
      return;
    }

    await next();
    if (ctx.status === 200 && ctx.body !== undefined) {
      cache.set(key, ctx.body);
      ctx.set('X-Cache', 'MISS');
    }
  };
}

module.exports = cacheMiddleware;
