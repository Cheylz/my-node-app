const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const { printAuthor } = require('../lib/author');
const { connectDatabase, dbMiddleware, seedIfEmpty, GROUP_NAME } = require('./db');
const usersRouter = require('./routes/users');
const { HttpError } = require('./errors');
const { groupHeaderMiddleware } = require('../lib/groupHeader');

function createApp(db) {
  const app = new Koa();

  app.use(groupHeaderMiddleware());

  app.use(async (ctx, next) => {
    try {
      await next();
      if (ctx.status === 404 && ctx.body === undefined) {
        ctx.status = 404;
        ctx.body = { error: 'Not found', status: 404 };
      }
    } catch (error) {
      let status = error.status || 500;
      let body;
      if (error instanceof HttpError) {
        body = { error: error.message, status };
        if (error.details) {
          body.details = error.details;
        }
      } else if (error.code === 11000) {
        status = 409;
        body = { error: 'Email already exists', status };
      } else {
        status = 500;
        console.error(error);
        body = { error: 'Internal server error', status };
      }
      ctx.status = status;
      ctx.body = body;
    }
  });

  app.use(dbMiddleware(db));
  app.use(bodyParser({ enableTypes: ['json'] }));
  app.use(usersRouter.routes());
  app.use(usersRouter.allowedMethods());

  return app;
}

async function start() {
  printAuthor();
  const port = Number(process.env.PORT || 3001);
  const database = await connectDatabase();
  await seedIfEmpty(database.db);
  console.log('[INFO] MongoDB подключена');
  console.log(`[INFO] Группа: ${GROUP_NAME}`);

  const app = createApp(database.db);
  const server = app.listen(port, () => {
    console.log(`[INFO] Koa-сервер на порту ${port}`);
  });

  const shutdown = async () => {
    server.close();
    await database.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  start().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { createApp };
