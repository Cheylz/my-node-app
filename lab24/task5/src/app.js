const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const { groupHeaderMiddleware } = require('../../lib/groupHeader');
const errorMiddleware = require('./middleware/error');
const loggerMiddleware = require('./middleware/logger');
const metricsMiddleware = require('./middleware/metrics');
const dbMiddleware = require('./middleware/db');
const {
  securityHeadersMiddleware,
  corsMiddleware,
  rateLimitMiddleware,
} = require('./middleware/security');

function createApp({ db, client, logger, config, router, metrics }) {
  const app = new Koa();
  app.proxy = Boolean(config.trustProxy);

  app.use(groupHeaderMiddleware());
  app.use(metricsMiddleware(metrics));
  app.use(loggerMiddleware(logger));
  app.use(errorMiddleware(logger));
  app.use(securityHeadersMiddleware());
  app.use(corsMiddleware(config.corsOrigins));
  app.use(
    rateLimitMiddleware({
      windowMs: config.rateLimitWindowMs,
      max: config.rateLimitMax,
    }),
  );
  app.use(dbMiddleware(db, client));
  app.use(bodyParser({ enableTypes: ['json'], jsonLimit: '2mb' }));
  app.use(router.routes());
  app.use(router.allowedMethods());

  return app;
}

module.exports = createApp;
