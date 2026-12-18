const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '..', '.env') });

const config = {
  port: Number(process.env.PORT || 3003),
  dbName: process.env.MONGODB_DB || 'bbmo_01_23',
  autoSeed: Number(process.env.AUTO_SEED || 40),
  bcryptRounds: 10,
};

module.exports = config;
