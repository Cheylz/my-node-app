const Router = require('@koa/router');
const validationMiddleware = require('../middleware/validation');
const { authMiddleware, requireRole, requireSelfOrAdmin } = require('../middleware/auth');
const { avatarUpload } = require('../middleware/upload');
const {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  searchQuerySchema,
  exportQuerySchema,
  importUsersSchema,
} = require('../schemas/userSchemas');

function createUsersRouter({ controller, tokenService, config }) {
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
    validationMiddleware(exportQuerySchema, 'query'),
    controller.exportUsers,
  );
  router.post(
    '/import',
    authMiddleware(tokenService),
    requireRole('admin', 'moderator'),
    validationMiddleware(importUsersSchema),
    controller.importUsers,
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
  router.post(
    '/:id/avatar',
    authMiddleware(tokenService),
    requireSelfOrAdmin(),
    avatarUpload({ maxBytes: config.avatarMaxBytes }),
    controller.uploadAvatar,
  );

  return router;
}

module.exports = createUsersRouter;
