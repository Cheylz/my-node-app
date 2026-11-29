const Koa = require('koa');
const app = new Koa();

app.use(ctx => {
    ctx.type = 'html';
    ctx.body = `<h1>Лабораторная работа №15</h1>
                <p>Группа: 478</p>
                <p>${new Date().toLocaleString('ru-RU')}</p>
                <p>Добро пожаловать!</p>`;
});

app.listen(3000, () => console.log('Сервер запущен: http://localhost:3000'));