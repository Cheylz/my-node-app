const { HttpError } = require('../errors');

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '0',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=15552000; includeSubDomains',
};

function securityHeadersMiddleware() {
  return async (ctx, next) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      ctx.set(name, value);
    }
    await next();
  };
}

function corsMiddleware(origins) {
  const allowed = new Set(origins);
  return async (ctx, next) => {
    const origin = ctx.headers.origin;
    ctx.set('Vary', 'Origin');
    if (origin) {
      if (!allowed.has(origin)) {
        throw new HttpError(403, 'CORS origin not allowed');
      }
      ctx.set('Access-Control-Allow-Origin', origin);
      ctx.set('Access-Control-Allow-Credentials', 'true');
      ctx.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      ctx.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    }
    if (ctx.method === 'OPTIONS') {
      ctx.status = 204;
      return;
    }
    await next();
  };
}

function rateLimitMiddleware({ windowMs, max }) {
  const buckets = new Map();
  return async (ctx, next) => {
    const key = ctx.ip || ctx.req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    if (buckets.size > 10000) {
      for (const [entryKey, entry] of buckets) {
        if (entry.resetAt <= now) {
          buckets.delete(entryKey);
        }
      }
    }
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    ctx.set('X-RateLimit-Limit', String(max));
    ctx.set('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));

    if (bucket.count > max) {
      ctx.set('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      throw new HttpError(429, 'Too many requests');
    }

    await next();
  };
}

module.exports = {
  SECURITY_HEADERS,
  securityHeadersMiddleware,
  corsMiddleware,
  rateLimitMiddleware,
};
