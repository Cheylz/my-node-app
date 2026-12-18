const Router = require('@koa/router');

function createRouter({ controller, system }) {
  const router = new Router({ prefix: '/api' });

  router.get('/students', controller.list);
  router.get('/students/stats', controller.stats);
  router.get('/students/search', controller.search);
  router.post('/students/batch', controller.batchCreate);
  router.get('/students/:id', controller.getById);
  router.post('/students', controller.create);
  router.put('/students/:id', controller.update);
  router.delete('/students/:id', controller.remove);

  router.get('/metrics', system.metrics);
  router.get('/health', system.health);

  return router;
}

module.exports = createRouter;
