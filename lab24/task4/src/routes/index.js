const Router = require('@koa/router');
const createUsersRouter = require('./users');
const createAuthRouter = require('./auth');
const createAdminRouter = require('./admin');

function createRouter({ controller, authController, adminController, tokenService }) {
  const router = new Router();

  const authRouter = createAuthRouter(authController);
  router.use(authRouter.routes(), authRouter.allowedMethods());

  const usersRouter = createUsersRouter({ controller, tokenService });
  router.use(usersRouter.routes(), usersRouter.allowedMethods());

  const adminRouter = createAdminRouter({ adminController, tokenService });
  router.use(adminRouter.routes(), adminRouter.allowedMethods());

  return router;
}

module.exports = createRouter;
