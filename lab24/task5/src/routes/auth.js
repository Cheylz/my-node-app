const Router = require('@koa/router');
const validationMiddleware = require('../middleware/validation');
const { registerSchema, loginSchema, refreshSchema } = require('../schemas/authSchemas');

function createAuthRouter(authController) {
  const router = new Router({ prefix: '/api/auth' });

  router.post('/register', validationMiddleware(registerSchema), authController.register);
  router.post('/login', validationMiddleware(loginSchema), authController.login);
  router.post('/refresh', validationMiddleware(refreshSchema), authController.refresh);
  router.post('/logout', validationMiddleware(refreshSchema), authController.logout);

  return router;
}

module.exports = createAuthRouter;
