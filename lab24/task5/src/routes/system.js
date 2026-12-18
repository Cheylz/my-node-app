const Router = require('@koa/router');

function createSystemRouter(systemController) {
  const router = new Router();

  router.get('/health', systemController.health);
  router.get('/ready', systemController.ready);
  router.get('/metrics', systemController.metricsEndpoint);
  router.get('/api-docs', systemController.apiDocs);
  router.get('/api-docs/openapi.json', systemController.openapi);
  router.get('/api-docs/:file', systemController.swaggerAsset);
  router.get('/uploads/avatars/:file', systemController.avatarFile);

  return router;
}

module.exports = createSystemRouter;
