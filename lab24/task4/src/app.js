const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const { groupHeaderMiddleware } = require('../../lib/groupHeader');
const errorMiddleware = require('./middleware/error');
const loggerMiddleware = require('./middleware/logger');
const dbMiddleware = require('./middleware/db');
const {
  securityHeadersMiddleware,
  corsMiddleware,
  rateLimitMiddleware,
} = require('./middleware/security');

function createApp({ db, client, logger, config, router }) {
  const app = new Koa();

  app.use(groupHeaderMiddleware());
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
  app.use(bodyParser({ enableTypes: ['json'], jsonLimit: '1mb' }));
  app.use(router.routes());
  app.use(router.allowedMethods());

  return app;
}

module.exports = createApp;
