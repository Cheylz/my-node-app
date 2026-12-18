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
  port: Number(process.env.PORT || 3004),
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
};

module.exports = config;
