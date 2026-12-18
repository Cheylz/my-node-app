const Router = require('@koa/router');
const validationMiddleware = require('../middleware/validation');
const { createUserSchema, updateUserSchema } = require('../schemas/userSchemas');

function createUsersRouter(controller) {
  const router = new Router({ prefix: '/api/users' });

  router.get('/', controller.list);
  router.get('/:id', controller.getById);
  router.post('/', validationMiddleware(createUserSchema), controller.create);
  router.put('/:id', validationMiddleware(updateUserSchema), controller.update);
  router.delete('/:id', controller.remove);

  return router;
}

module.exports = createUsersRouter;
