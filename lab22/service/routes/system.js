const Router = require('@koa/router');
const controller = require('../controllers/systemController');

const router = new Router({ prefix: '/api' });

router.get('/metrics', controller.metrics);
router.get('/cache/stats', controller.cacheStats);

module.exports = router;
