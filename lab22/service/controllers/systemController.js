const { cache } = require('../lib/cache');
const metrics = require('../lib/metrics');
const config = require('../config');

module.exports = {
    cacheStats(ctx) {
        ctx.body = { group: config.group, ...cache.stats() };
    },

    metrics(ctx) {
        ctx.body = { group: config.group, ...metrics.snapshot(cache.stats()) };
    },
};
