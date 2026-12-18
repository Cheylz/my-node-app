const { toMssqlConfig, connect, normalizeCode } = require('../../sqlserver');
const config = require('./index');
const { error } = require('../lib/logger');

function createPool() {
    return connect(toMssqlConfig(config.db), {
        onError: (err) => error(`[POOL ERROR] ${normalizeCode(err)}: ${err.message}`),
    });
}

function createMigrationConnection() {
    return connect(toMssqlConfig({ ...config.db, poolLimit: 1 }));
}

module.exports = { createPool, createMigrationConnection };
