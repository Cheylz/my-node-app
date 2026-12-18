const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '..', '.env') });

const isProduction = process.env.NODE_ENV === 'production';
if (
  isProduction &&
  (!process.env.JWT_SECRET || !process.env.JWT_REFRESH_SECRET)
) {
  throw new Error('JWT_SECRET и JWT_REFRESH_SECRET обязательны в production');
}

const config = {
  serviceName: 'lab24-users-api',
  version: '1.0.0',
  port: Number(process.env.PORT || 3005),
  wsPort: Number(process.env.WS_PORT || 3011),
  dbName: process.env.MONGODB_DB || 'bbmo_01_23',
  autoSeed: Number(process.env.AUTO_SEED || 40),
  bcryptRounds: 10,
  jwtSecret: process.env.JWT_SECRET || 'dev_access_secret',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret',
  accessTokenTtl: Number(process.env.ACCESS_TOKEN_TTL || 900),
  refreshTokenTtl: Number(process.env.REFRESH_TOKEN_TTL || 604800),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 100),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  logFormat: process.env.LOG_FORMAT || 'json',
  cacheTtlMs: Number(process.env.CACHE_TTL_MS || 60000),
  uploadsDir: process.env.UPLOADS_DIR || path.join(__dirname, '..', '..', 'uploads'),
  avatarMaxBytes: Number(process.env.AVATAR_MAX_BYTES || 2 * 1024 * 1024),
  trustProxy: process.env.TRUST_PROXY === 'true',
};

module.exports = config;
