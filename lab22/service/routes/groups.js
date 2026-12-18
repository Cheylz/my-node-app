const Router = require('@koa/router');
const controller = require('../controllers/groupController');

const router = new Router({ prefix: '/api/groups' });

router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:id/students', controller.students);

module.exports = router;
