const Router = require('@koa/router');
const validationMiddleware = require('../middleware/validation');
const { authMiddleware, requireRole } = require('../middleware/auth');
const { listUsersQuerySchema } = require('../schemas/userSchemas');

function createAdminRouter({ adminController, tokenService }) {
  const router = new Router({ prefix: '/api/admin' });

  router.get(
    '/users',
    authMiddleware(tokenService),
    requireRole('admin'),
    validationMiddleware(listUsersQuerySchema, 'query'),
    adminController.list,
  );

  return router;
}

module.exports = createAdminRouter;
