const Koa = require('koa');
const Router = require('@koa/router');
const bodyParser = require('koa-bodyparser');

const app = new Koa();
const router = new Router({ prefix: '/api/users' });

function validateUser(body) {
    if (!body || typeof body.name !== 'string' || body.name.trim() === '')
        return 'Поле "name" обязательно';
    if (typeof body.group !== 'string' || body.group.trim() === '')
        return 'Поле "group" обязательно';
    return null; // null значит, что ошибок нет
}

function findUser(ctx) {
    const user = users.find(u => u.id === Number(ctx.params.id));
    if (!user) {
        ctx.status = 404;
        ctx.body = { error: 'Пользователь не найден' };
    }
    return user; // undefined, если не нашли
}

let users = [
    { id: 1, name: 'Мандрыкин Никита', group: '478' },
    { id: 2, name: 'Чилек Марк', group: '478' },
];
let nextId = 3;

router.get('/', ctx => {
    ctx.body = users;
});

router.post('/', ctx => {
    const error = validateUser(ctx.request.body);
    if (error) {
        ctx.status = 400;
        ctx.body = { error };
        return;
    }
    const user = {
        id: nextId++,
        name: ctx.request.body.name.trim(),
        group: ctx.request.body.group.trim(),
    };
    users.push(user);
    ctx.status = 201;      // 201 = «создано»
    ctx.body = user;       
});

router.put('/:id', ctx => {
    const user = findUser(ctx);
    if (!user) return;                       // 404 уже выставлен в findUser

    const error = validateUser(ctx.request.body);
    if (error) {
        ctx.status = 400;
        ctx.body = { error };
        return;
    }
    user.name = ctx.request.body.name.trim();
    user.group = ctx.request.body.group.trim();
    ctx.body = user;                         
});

router.delete('/:id', ctx => {
    const user = findUser(ctx);
    if (!user) return;
    users = users.filter(u => u.id !== user.id);
    ctx.body = { message: `Пользователь ${user.id} успешно удалён` };
});

app.use(bodyParser());          
app.use(router.routes());
app.use(router.allowedMethods());

app.listen(3000, () => {
    console.log('Сервер запущен: http://localhost:3000/api/users');
});