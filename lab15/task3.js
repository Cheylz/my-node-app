const Koa = require('koa');
const Router = require('@koa/router');

const app = new Koa();
const router = new Router();

const pad = n => String(n).padStart(2, '0');
function formatDate(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function logger(ctx, next) {
    const start = Date.now();
    await next();                      // выполняется весь остальной запрос
    const ms = Date.now() - start;
    console.log(`[${formatDate(new Date())}] ${ctx.method} ${ctx.path} - ${ms}ms`);
}

async function errorHandler(ctx, next) {
    try {
        await next();
    } catch (err) {
        const status = err.status || 500;
        ctx.status = status;
        ctx.body = {
            error: status === 500 ? 'Внутренняя ошибка сервера' : err.message,
            status,
        };
    }
}

async function auth(ctx, next) {
    if (!ctx.get('Authorization')) {       // ctx.get читает заголовок запроса
        ctx.status = 401;
        ctx.body = { error: 'Требуется авторизация', status: 401 };
        return;                            // дальше не пускаем
    }
    await next();                          // заголовок есть, идём в маршрут
}

router.get('/', ctx => {
    ctx.body = { message: 'Сервер работает' };
});

router.get('/protected', auth, ctx => {   // auth стоит ПЕРЕД обработчиком
    ctx.body = { message: 'Доступ разрешён' };
});

router.get('/error', () => {
    throw new Error('Тестовая ошибка');
});

app.use(logger);          // 1-й: чтобы засечь время всего запроса
app.use(errorHandler);    // 2-й: чтобы поймать ошибки всего, что ниже
app.use(router.routes());
app.use(router.allowedMethods());

app.listen(3000, () => console.log('Сервер запущен: http://localhost:3000'));