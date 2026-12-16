
const http = require('http');

const GROUP = 'ББМО-01-23';
const PORT = 3000;

const GROUP_HEADER = Buffer.from(GROUP, 'utf8').toString('latin1');
const decodeHeader = (v) => Buffer.from(String(v), 'latin1').toString('utf8');

const pad = (n) => String(n).padStart(2, '0');
function timestamp(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function setCommonHeaders(res) {
    res.setHeader('X-Powered-By', 'Node.js');
    res.setHeader('X-Group', GROUP_HEADER);
    res.setHeader('Cache-Control', 'no-cache');
}

function sendJson(res, status, data) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');   
    setCommonHeaders(res);
    res.end(JSON.stringify(data, null, 2) + '\n');
}

function sendHtml(res, status, html) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');         
    setCommonHeaders(res);
    res.end(html);
}

function handleHeaders(req, res) {
    sendJson(res, 200, {
        headers: req.headers,
        special: {
            'user-agent': req.headers['user-agent'] || null,
            accept: req.headers['accept'] || null,
            host: req.headers['host'] || null,
            'content-type': req.headers['content-type'] || null,
        },
        method: req.method,
        url: req.url,
        httpVersion: req.httpVersion,
    });
}

function handleSet(req, res) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    setCommonHeaders(res);
    res.setHeader('X-Custom-Header', 'lab20');           
    res.setHeader('X-Temp', 'will-be-removed');

    const tempBefore = res.hasHeader('X-Temp');           
    res.removeHeader('X-Temp');                           
    const tempAfter = res.hasHeader('X-Temp');

    const rows = [
        `getHeader('Content-Type') = ${escapeHtml(res.getHeader('Content-Type'))}`,   
        `getHeader('X-Powered-By') = ${escapeHtml(res.getHeader('X-Powered-By'))}`,
        `getHeader('X-Group') = ${escapeHtml(decodeHeader(res.getHeader('X-Group')))}`,
        `getHeader('Cache-Control') = ${escapeHtml(res.getHeader('Cache-Control'))}`,
        `getHeader('X-Custom-Header') = ${escapeHtml(res.getHeader('X-Custom-Header'))}`,
        `hasHeader('X-Temp') до removeHeader: ${tempBefore}`,
        `hasHeader('X-Temp') после removeHeader: ${tempAfter}`,
    ];
    res.end(`<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><title>Заголовки ответа</title></head>
<body>
<h1>Заголовки ответа установлены</h1>
<pre>${rows.join('\n')}</pre>
<p>Группа: ${GROUP}</p>
</body></html>
`);
}

function handleCheck(req, res, url) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    setCommonHeaders(res);

    const result = {
        hasContentType: res.hasHeader('Content-Type'),
        hasXGroup: res.hasHeader('X-Group'),
        hasUnknown: res.hasHeader('X-Unknown'),
    };
    const name = url.searchParams.get('name');
    if (name) result[`has_${name}`] = res.hasHeader(name);

    res.statusCode = 200;
    res.end(JSON.stringify(result, null, 2) + '\n');
}

function parseUrl(req) {
    try {
        return new URL('http://localhost' + req.url);
    } catch {
        return null;
    }
}

const server = http.createServer((req, res) => {
    res.on('finish', () => {
        console.log(`[${timestamp()}] [${GROUP}] ${req.method} ${req.url} ${res.statusCode}`);
    });

    const url = parseUrl(req);
    if (!url) return sendJson(res, 400, { error: 'Некорректный URL', status: 400 });

    const known = ['/headers', '/headers/set', '/headers/check'];
    if (!known.includes(url.pathname)) {
        return sendJson(res, 404, { error: `Путь ${url.pathname} не найден`, status: 404 });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return sendJson(res, 405, { error: 'Метод не поддерживается', status: 405 });
    }

    try {
        if (url.pathname === '/headers') return handleHeaders(req, res);
        if (url.pathname === '/headers/set') return handleSet(req, res);
        return handleCheck(req, res, url);
    } catch (err) {
        console.error(`[ERROR] ${err.message}`);
        if (!res.headersSent) sendJson(res, 500, { error: 'Внутренняя ошибка сервера', status: 500 });
        else res.end();
    }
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
    console.log(`Сервер запущен на порту ${PORT} (группа ${GROUP})`);
});
