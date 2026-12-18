const Router = require('@koa/router');
const createUsersRouter = require('./users');
const createAuthRouter = require('./auth');
const createAdminRouter = require('./admin');
const createSystemRouter = require('./system');

function createRouter({
  controller,
  authController,
  adminController,
  systemController,
  tokenService,
  config,
}) {
  const router = new Router();

  const systemRouter = createSystemRouter(systemController);
  router.use(systemRouter.routes(), systemRouter.allowedMethods());

  const authRouter = createAuthRouter(authController);
  router.use(authRouter.routes(), authRouter.allowedMethods());

  const usersRouter = createUsersRouter({ controller, tokenService, config });
  router.use(usersRouter.routes(), usersRouter.allowedMethods());

  const adminRouter = createAdminRouter({ adminController, tokenService });
  router.use(adminRouter.routes(), adminRouter.allowedMethods());

  return router;
}

module.exports = createRouter;
