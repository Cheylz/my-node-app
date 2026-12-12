
const http = require('http');

const GROUP = 'ББМО-01-23';
const PORT = 3000;
const MAX_BODY = 1024 * 1024;   

const pad = (n) => String(n).padStart(2, '0');
function timestamp(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function readBody(req, limit) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let exceeded = false;

        req.on('data', (chunk) => {       
            size += chunk.length;
            if (size > limit) {              
                exceeded = true;            
                chunks.length = 0;
                return;
            }
            chunks.push(chunk);
        });

        req.on('end', () => {               
            if (exceeded) {
                const err = new Error('Payload Too Large');
                err.status = 413;
                err.size = size;
                return reject(err);
            }
            resolve(Buffer.concat(chunks));
        });

        req.on('error', reject);             
    });
}

function sendText(res, status, text, extraHeaders = {}) {
    const buf = Buffer.from(text, 'utf8');
    res.writeHead(status, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': buf.length,
        ...extraHeaders,
    });
    res.end(buf);
}

function sendJson(res, status, data) {
    const buf = Buffer.from(JSON.stringify(data, null, 2) + '\n', 'utf8');
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': buf.length,
    });
    res.end(buf);
}

const mediaType = (req) => (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();

function rejectTooLarge(req, res, size) {
    res.bodySize = size;
    sendText(res, 413, '413 Payload Too Large');
    req.resume();
}

async function echo(req, res) {
    const declared = Number(req.headers['content-length']);
    if (declared > MAX_BODY) return rejectTooLarge(req, res, declared);

    const body = await readBody(req, MAX_BODY);
    res.bodySize = body.length;

    const rawType = req.headers['content-type'] || 'application/octet-stream';

    if (mediaType(req) === 'application/json') {
        let data;
        try {
            data = JSON.parse(body.toString('utf8'));
        } catch {
            return sendJson(res, 400, { error: 'Некорректный JSON', status: 400 });
        }
        const isObject = data !== null && typeof data === 'object' && !Array.isArray(data);
        return sendJson(res, 200, isObject ? { ...data, group: GROUP } : { data, group: GROUP });
    }

    res.writeHead(200, { 'Content-Type': rawType, 'Content-Length': body.length });
    res.end(body);
}

async function form(req, res) {
    if (mediaType(req) !== 'application/x-www-form-urlencoded') {
        return sendJson(res, 415, {
            error: 'Нужен Content-Type: application/x-www-form-urlencoded',
            status: 415,
        });
    }
    const declared = Number(req.headers['content-length']);
    if (declared > MAX_BODY) return rejectTooLarge(req, res, declared);

    const body = await readBody(req, MAX_BODY);
    res.bodySize = body.length;

    const result = {};
    for (const [key, value] of new URLSearchParams(body.toString('utf8'))) {
        if (key in result) {                 
            result[key] = [].concat(result[key], value);
        } else {
            result[key] = value;
        }
    }
    sendJson(res, 200, result);
}

const server = http.createServer(async (req, res) => {
    res.on('finish', () => {
        const size = res.bodySize === undefined ? '' : ` тело=${res.bodySize} байт`;
        console.log(`[${timestamp()}] [${GROUP}] ${req.method} ${req.url} ${res.statusCode}${size}`);
    });

    const pathname = req.url.split('?')[0];
    try {
        if (pathname === '/echo' || pathname === '/form') {
            if (req.method !== 'POST') {
                return sendText(res, 405, '405 Method Not Allowed', { Allow: 'POST' });
            }
            return await (pathname === '/echo' ? echo(req, res) : form(req, res));
        }
        if (pathname === '/' && req.method === 'GET') {
            return sendText(res, 200,
                `Эхо-сервер (группа ${GROUP})\nPOST /echo  - вернуть тело назад\nPOST /form  - разобрать form-data\nЛимит тела: 1 МБ\n`);
        }
        sendText(res, 404, `404 Not Found: ${pathname}`);
    } catch (err) {
        if (err.status === 413) {
            res.bodySize = err.size;
            return sendText(res, 413, '413 Payload Too Large');
        }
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
    console.log(`Сервер запущен на порту ${PORT} (группа ${GROUP}), лимит тела: ${MAX_BODY / 1024} КБ`);
});
