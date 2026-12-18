const { log } = require('../lib/logger');

module.exports = async function requestLogger(ctx, next) {
    const started = process.hrtime.bigint();
    try {
        await next();
    } finally {
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        log(`HTTP ${ctx.method} ${ctx.originalUrl} ${ctx.status} (${ms.toFixed(1)}ms)`);
    }
};
