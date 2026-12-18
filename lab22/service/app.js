const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const config = require('./config');
const routers = require('./routes');
const { createDb } = require('./lib/instrumentedDb');
const { log } = require('./lib/logger');
const metrics = require('./lib/metrics');
const requestLogger = require('./middleware/logger');
const errorHandler = require('./middleware/errorHandler');
const dbMiddleware = require('./middleware/db');
const cacheMiddleware = require('./middleware/cache');

function createApp(pool) {
    const app = new Koa();
    const db = createDb(pool, { log, metrics });

    app.use(requestLogger);
    app.use(errorHandler);
    app.use(dbMiddleware(db));
    app.use(bodyParser({ enableTypes: ['json'], jsonLimit: config.bodyLimit }));
    app.use(cacheMiddleware);

    for (const router of routers) {
        app.use(router.routes());
        app.use(router.allowedMethods());
    }
    return app;
}

module.exports = { createApp };
