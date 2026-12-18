const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const { groupHeaderMiddleware } = require('../../lib/groupHeader');
const errorMiddleware = require('./middleware/error');
const loggerMiddleware = require('./middleware/logger');
const dbMiddleware = require('./middleware/db');
const createRouter = require('./routes');

function createApp({ db, client, logger, controller }) {
  const app = new Koa();
  const router = createRouter(controller);

  app.use(groupHeaderMiddleware());
  app.use(errorMiddleware(logger));
  app.use(loggerMiddleware(logger));
  app.use(dbMiddleware(db, client));
  app.use(bodyParser({ enableTypes: ['json'], jsonLimit: '1mb' }));
  app.use(router.routes());
  app.use(router.allowedMethods());

  return app;
}

module.exports = createApp;
