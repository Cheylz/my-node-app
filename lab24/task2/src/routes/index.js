const Router = require('@koa/router');
const createUsersRouter = require('./users');

function createRouter(controller) {
  const router = new Router();
  const usersRouter = createUsersRouter(controller);
  router.use(usersRouter.routes(), usersRouter.allowedMethods());
  return router;
}

module.exports = createRouter;
