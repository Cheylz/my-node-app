const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const config = {
  port: Number(process.env.PORT || 3000),
  wsPort: Number(process.env.WS_PORT || 3001),
  dbName: process.env.MONGODB_DB || 'bbmo_01_23',
  cacheTtlMs: Number(process.env.CACHE_TTL_MS || 60000),
  autoSeed: Number(process.env.AUTO_SEED || 200),
  groupName: 'ББМО-01-23',
};

module.exports = config;
