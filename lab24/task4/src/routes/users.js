const Router = require('@koa/router');
const validationMiddleware = require('../middleware/validation');
const { authMiddleware, requireSelfOrAdmin } = require('../middleware/auth');
const {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  searchQuerySchema,
} = require('../schemas/userSchemas');

function createUsersRouter({ controller, tokenService }) {
  const router = new Router({ prefix: '/api/users' });

  router.get(
    '/',
    validationMiddleware(listUsersQuerySchema, 'query'),
    controller.list,
  );
  router.get(
    '/search',
    validationMiddleware(searchQuerySchema, 'query'),
    controller.search,
  );
  router.get('/stats', controller.stats);
  router.get(
    '/export',
    validationMiddleware(listUsersQuerySchema, 'query'),
    controller.exportCsv,
  );
  router.get('/:id', controller.getById);
  router.post(
    '/',
    authMiddleware(tokenService),
    validationMiddleware(createUserSchema),
    controller.create,
  );
  router.put(
    '/:id',
    authMiddleware(tokenService),
    requireSelfOrAdmin(),
    validationMiddleware(updateUserSchema),
    controller.update,
  );
  router.delete(
    '/:id',
    authMiddleware(tokenService),
    requireSelfOrAdmin(),
    controller.remove,
  );

  return router;
}

module.exports = createUsersRouter;
