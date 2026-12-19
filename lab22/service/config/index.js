const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });

module.exports = {
    group: 'ББМО-01-23',
    port: Number(process.env.PORT) || 3000,
    bodyLimit: '100kb',
    cacheTtlMs: 60 * 1000,
    maxPageSize: 100,
    maxBatchSize: 500,
    db: {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT) || 1433,
        instance: process.env.DB_INSTANCE || '',
        user: process.env.DB_USER || 'student',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'bbmo_01_23',
        poolLimit: Number(process.env.DB_POOL_LIMIT) || 10,
        encrypt: process.env.DB_ENCRYPT === 'true',
    },
};
