const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const errorMiddleware = require('./middleware/error');
const loggerMiddleware = require('./middleware/logger');
const metricsMiddleware = require('./middleware/metrics');
const dbMiddleware = require('./middleware/db');
const cacheMiddleware = require('./middleware/cache');

function createApp({ db, metrics, cache, logger, router }) {
  const app = new Koa();

  app.use(metricsMiddleware(metrics));
  app.use(errorMiddleware(logger));
  app.use(loggerMiddleware(logger));
  app.use(dbMiddleware(db));
  app.use(cacheMiddleware(cache));
  app.use(bodyParser({ enableTypes: ['json'], jsonLimit: '1mb' }));
  app.use(router.routes());
  app.use(router.allowedMethods());

  return app;
}

module.exports = createApp;
