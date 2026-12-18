const { cache } = require('../lib/cache');

const SKIPPED = ['/api/metrics', '/api/cache/stats'];

module.exports = async function cacheMiddleware(ctx, next) {
    if (!ctx.path.startsWith('/api/') || SKIPPED.includes(ctx.path)) {
        await next();
        return;
    }

    if (ctx.method === 'GET') {
        const cached = cache.get(ctx.url);
        if (cached !== undefined) {
            ctx.status = 200;
            ctx.body = cached;
            ctx.set('X-Cache', 'HIT');
            return;
        }
        await next();
        if (ctx.status === 200 && ctx.body !== undefined) {
            cache.set(ctx.url, ctx.body);
            ctx.set('X-Cache', 'MISS');
        }
        return;
    }

    await next();
    if (ctx.status < 400) cache.clear();
};
