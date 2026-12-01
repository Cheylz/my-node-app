
const express = require('express');

const PORT = 3000;
const STUDENT = {
    fullName: 'Мандрыкин Никита Александрович',
    group: '478',
    email: 'nikitosukropchik@gmail.com',       
    telegram: '@Cheylz',
    github: 'https://github.com/Cheylz',
};
const ROUTES = [
    { path: '/', description: 'Главная страница' },
    { path: '/about', description: 'Информация о разработчике' },
    { path: '/contacts', description: 'Контактная информация' },
];

const app = express();

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function page(title, body) {
    return `<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="utf-8">
    <title>${escapeHtml(title)}</title>
    <style>
        body { font-family: Arial, sans-serif; background: #f2f5fa; display: flex; justify-content: center; padding-top: 50px; }
        .card { background: #fff; padding: 28px 44px; border-radius: 12px; box-shadow: 0 4px 16px rgba(0,0,0,.12); min-width: 420px; }
        h1 { color: #2c3e50; margin-top: 0; }
        a { color: #2a6fdb; }
        li { margin: 6px 0; }
    </style>
</head>
<body><div class="card">${body}</div></body>
</html>`;
}

app.get('/', (req, res) => {
    const now = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Minsk' });
    const links = ROUTES.map(r => `<li><a href="${r.path}">${r.path}</a> — ${escapeHtml(r.description)}</li>`).join('');
    res.send(page('Лабораторная работа №16', `
        <h1>Лабораторная работа №16</h1>
        <p><b>Группа:</b> ${escapeHtml(STUDENT.group)}</p>
        <p><b>Текущая дата и время:</b> ${escapeHtml(now)}</p>
        <p>Добро пожаловать! Этот сервер работает на Express.js.</p>
        <h3>Доступные маршруты</h3>
        <ul>${links}</ul>`));
});

app.get('/about', (req, res) => {
    res.send(page('О разработчике', `
        <h1>О разработчике</h1>
        <p><b>ФИО:</b> ${escapeHtml(STUDENT.fullName)}</p>
        <p><b>Группа:</b> ${escapeHtml(STUDENT.group)}</p>
        <p><b>Работа:</b> Лабораторная работа №16 — исследование Express.js</p>
        <p><a href="/">На главную</a></p>`));
});

app.get('/contacts', (req, res) => {
    res.send(page('Контакты', `
        <h1>Контакты</h1>
        <p><b>Email:</b> ${escapeHtml(STUDENT.email)}</p>
        <p><b>Telegram:</b> ${escapeHtml(STUDENT.telegram)}</p>
        <p><b>GitHub:</b> <a href="${escapeHtml(STUDENT.github)}">${escapeHtml(STUDENT.github)}</a></p>
        <p><a href="/">На главную</a></p>`));
});

app.use((req, res) => {
    res.status(404).send(page('404', '<h1>404</h1><p>Страница не найдена</p><p><a href="/">На главную</a></p>'));
});

app.listen(PORT, () => {
    console.log(`Сервер (задание 1) запущен: http://localhost:${PORT}`);
});
