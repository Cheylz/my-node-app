
const http = require('http');

const GROUP = '478';
const STUDENT = '[Мандрыкин Никита]';   
const PORT = 3000;

const pad = (n) => String(n).padStart(2, '0');
function timestamp(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function page(title, lines) {
    const body = lines.map((line) => `    <p>${line}</p>`).join('\n');
    return `<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="utf-8">
    <title>${escapeHtml(title)}</title>
</head>
<body>
    <h1>${escapeHtml(title)}</h1>
${body}
</body>
</html>
`;
}

const server = http.createServer((req, res) => {
    const pathname = req.url.split('?')[0];   
    let status = 200;
    let html;0

    if (req.method !== 'GET' && req.method !== 'HEAD') {
        status = 405;
        res.setHeader('Allow', 'GET, HEAD');
        html = page('405 Method Not Allowed', [`Метод ${escapeHtml(req.method)} не поддерживается`]);
    } else if (pathname === '/') {
        html = page('Лабораторная работа №20', [
            `Группа: ${GROUP}`,
            `Метод: ${escapeHtml(req.method)}`,
            `URL: ${escapeHtml(req.url)}`,
        ]);
    } else if (pathname === '/about') {
        html = page('О студенте', [
            `Группа: ${GROUP}`,
            `Студент: ${escapeHtml(STUDENT)}`,
        ]);
    } else {
        status = 404;
        html = page('404 Not Found', [`Путь ${escapeHtml(pathname)} не найден`]);
    }

    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);

    res.on('finish', () => {
        console.log(`[${timestamp()}] ${req.method} ${req.url} ${res.statusCode}`);
    });
});

function onClientError(err, socket) {
    if (!socket.writable || socket.destroyed) return;
    const hint = err.code === 'HPE_INVALID_URL'
        ? 'Некорректный URL: закодируйте не-ASCII символы (например %D0%91 вместо Б) или используйте curl -G --data-urlencode.'
        : 'Некорректный запрос.';
    const body = JSON.stringify({ error: hint, status: 400 });
    socket.end(
        'HTTP/1.1 400 Bad Request\r\n' +
        'Content-Type: application/json; charset=utf-8\r\n' +
        `Content-Length: ${Buffer.byteLength(body)}\r\n` +
        'Connection: close\r\n\r\n' + body
    );
}

server.on('clientError', onClientError);

server.listen(PORT, () => {
    console.log(`Сервер запущен на порту ${PORT}`);
});
