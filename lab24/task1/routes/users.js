const Router = require('@koa/router');
const controller = require('../controllers/users');

const router = new Router({ prefix: '/api/users' });

router.get('/', controller.list);
router.get('/:id', controller.getById);
router.post('/', controller.create);
router.put('/:id', controller.update);
router.delete('/:id', controller.remove);

module.exports = router;
