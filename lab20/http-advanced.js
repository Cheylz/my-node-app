

'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream');
const crypto = require('crypto');
const { ensureCert } = require('./gen-cert');

const GROUP = 'ББМО-01-23';

const GROUP_HEADER = Buffer.from(GROUP, 'utf8').toString('latin1');

const HTTP_PORT = Number(process.env.HTTP_PORT) || 3000;
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 3443;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const BIG_FILE = path.join(DATA_DIR, 'big-file.bin');
const BIG_FILE_MB = Number(process.env.STREAM_MB) || 50;       
const CACHE_TTL_MS = 60 * 1000;                                
const MAX_BODY = 1024 * 1024;
const startedAt = Date.now();

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.pdf': 'application/pdf',
    '.zip': 'application/zip',
    '.woff2': 'font/woff2',
};

const pad = (n) => String(n).padStart(2, '0');
function timestamp(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1);

const accessLog = fs.createWriteStream(path.join(__dirname, 'access.log'), { flags: 'a' });

const metrics = { total: 0, byMethod: {}, byStatus: {} };

function countRequest(method, status) {
    metrics.total++;
    metrics.byMethod[method] = (metrics.byMethod[method] || 0) + 1;
    metrics.byStatus[status] = (metrics.byStatus[status] || 0) + 1;
}

const cache = new Map();                       
const cacheStats = { hits: 0, misses: 0, invalidations: 0 };

function cacheGet(key) {
    const entry = cache.get(key);
    if (!entry) return null;
    if (entry.expires < Date.now()) {          
        cache.delete(key);
        return null;
    }
    return entry;
}

function cacheInvalidate(prefix) {             
    for (const key of cache.keys()) {
        if (key.startsWith(prefix)) cache.delete(key);
    }
    cacheStats.invalidations++;
}

function send(res, status, body, contentType = 'application/json; charset=utf-8') {
    const buf = Buffer.isBuffer(body)
        ? body
        : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body, null, 2) + '\n', 'utf8');
    res.writeHead(status, { 'Content-Type': contentType, 'Content-Length': buf.length });
    res.end(res.req && res.req.method === 'HEAD' ? undefined : buf);

    if (res.cacheKey && status === 200) {
        cache.set(res.cacheKey, {
            status,
            contentType,
            body: buf,
            expires: Date.now() + CACHE_TTL_MS,
        });
    }
}

const sendText = (res, status, text) => send(res, status, text, 'text/plain; charset=utf-8');

function httpError(status, message) {
    const err = new Error(message);
    err.status = status;
    return err;
}

function readJson(req) {
    return new Promise((resolve, reject) => {
        const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        if (type !== 'application/json') return reject(httpError(415, 'Нужен Content-Type: application/json'));

        const chunks = [];
        let size = 0;
        let exceeded = false;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_BODY) { exceeded = true; chunks.length = 0; return; }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (exceeded) return reject(httpError(413, 'Payload Too Large'));
            try {
                const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error();
                resolve(data);
            } catch {
                reject(httpError(400, 'Тело запроса должно быть JSON-объектом'));
            }
        });
        req.on('error', reject);
    });
}

const middleware = [];
const use = (name, fn) => {
    fn.mwName = name;
    middleware.push(fn);
};

function handle(req, res) {
    req.mwTrail = [];           
    let index = 0;

    const next = (err) => {
        if (err) return errorHandler(err, req, res);   
        const fn = middleware[index++];
        if (!fn) return errorHandler(httpError(404, 'Не найдено'), req, res);

        req.mwTrail.push(fn.mwName);
        try {
            const result = fn(req, res, next);
            if (result && typeof result.catch === 'function') result.catch(next);   
        } catch (e) {
            next(e);                                   
        }
    };
    next();
}

function errorHandler(err, req, res) {
    const status = err.status || 500;
    if (status === 500) console.error(`[ERROR] ${req.method} ${req.url}: ${err.message}`);
    if (res.headersSent) {                            
        res.destroy();
        return;
    }
    send(res, status, { error: status === 500 ? 'Внутренняя ошибка сервера' : err.message, status });
}

use('parse-url', (req, res, next) => {
    const [rawPath, rawQuery = ''] = req.url.split('?');
    let pathname;
    try {
        pathname = decodeURIComponent(rawPath);
    } catch {
        return next(httpError(400, 'Некорректное кодирование URL'));
    }
    if (pathname.includes('\0')) return next(httpError(400, 'Некорректный путь'));
    req.pathname = pathname;
    req.query = Object.fromEntries(new URLSearchParams(rawQuery));
    next();
});

use('group-header', (req, res, next) => {
    res.req = req;
    res.setHeader('X-Group', GROUP_HEADER);
    res.setHeader('X-Powered-By', 'Node.js');
    next();
});

use('logger', (req, res, next) => {
    res.on('close', () => {
        if (!res.headersSent) return;                    
        countRequest(req.method, res.statusCode);
        const line = `[${timestamp()}] [${GROUP}] ${req.method} ${req.url} ${res.statusCode}`;
        console.log(line);
        accessLog.write(line + '\n');
    });
    next();
});

function etagFor(stat) {
    return `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
}

function isNotModified(req, stat, etag) {
    const inm = req.headers['if-none-match'];
    if (inm) {                                          
        return inm.split(',').map((t) => t.trim().replace(/^W\//, '')).some((t) => t === etag || t === '*');
    }
    const ims = Date.parse(req.headers['if-modified-since']);
    return !Number.isNaN(ims) && Math.floor(stat.mtimeMs / 1000) * 1000 <= ims;
}

use('static', (req, res, next) => {
    if (!req.pathname.startsWith('/static/')) return next();

    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return sendText(res, 405, '405 Method Not Allowed');
    }

    const relative = req.pathname.slice('/static/'.length);
    const filePath = path.resolve(PUBLIC_DIR, relative);

    if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
        return sendText(res, 403, '403 Forbidden');
    }

    fs.stat(filePath, (err, stat) => {
        if (err || !stat.isFile()) return sendText(res, 404, `404 Not Found: ${req.pathname}`);

        const etag = etagFor(stat);
        res.setHeader('ETag', etag);
        res.setHeader('Last-Modified', stat.mtime.toUTCString());
        res.setHeader('Cache-Control', 'max-age=60');

        if (isNotModified(req, stat, etag)) {           
            res.statusCode = 304;
            return res.end();
        }

        const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size });
        if (req.method === 'HEAD') return res.end();

        pipeline(fs.createReadStream(filePath), res, (pipeErr) => {
            if (!pipeErr) return;
            if (pipeErr.code === 'ERR_STREAM_PREMATURE_CLOSE') {
                console.warn(`[WARN] Клиент закрыл соединение при отдаче ${req.pathname}`);
            } else {
                console.error(`[ERROR] Статика ${req.pathname}: ${pipeErr.message}`);
            }
        });
    });
});

use('cache', (req, res, next) => {
    if (!req.pathname.startsWith('/api/')) return next();

    if (req.method === 'GET') {
        const hit = cacheGet(req.url);
        if (hit) {
            cacheStats.hits++;
            res.writeHead(hit.status, {
                'Content-Type': hit.contentType,
                'Content-Length': hit.body.length,
                'Cache-Control': 'max-age=60',
                'X-Cache': 'HIT',
            });
            return res.end(hit.body);                    // дальше по цепочке не идём
        }
        cacheStats.misses++;
        res.cacheKey = req.url;                          // send() сохранит ответ в кэш
        res.setHeader('Cache-Control', 'max-age=60');
        res.setHeader('X-Cache', 'MISS');
    } else {
        res.on('finish', () => {                         // данные изменились: сбрасываем кэш
            if (res.statusCode < 400) cacheInvalidate('/api/');
        });
    }
    next();
});

// 6. маршруты
const students = [
    { id: 1, name: 'Иван', group: GROUP },
    { id: 2, name: 'Мария', group: GROUP },
];
let nextId = 3;

function methodNotAllowed(res, allowed) {
    res.setHeader('Allow', allowed.join(', '));
    sendText(res, 405, '405 Method Not Allowed');
}

function streamBigFile(req, res) {
    fs.stat(BIG_FILE, (err, stat) => {
        if (err) return errorHandler(httpError(500, 'Файл для стриминга недоступен'), req, res);

        res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': stat.size,
            'Content-Disposition': 'attachment; filename="big-file.bin"',
        });
        if (req.method === 'HEAD') return res.end();

        let sent = 0;
        let nextMark = 10;
        const startedStream = Date.now();
        const stream = fs.createReadStream(BIG_FILE);

        stream.on('data', (chunk) => {                   
            sent += chunk.length;
            const percent = Math.floor((sent / stat.size) * 100);
            while (percent >= nextMark) {
                console.log(`[STREAM] ${nextMark}% (${mb(sent)} / ${mb(stat.size)} МБ)`);
                nextMark += 10;
            }
        });

        // pipeline = pipe() + корректная очистка при ошибке или обрыве соединения клиентом
        pipeline(stream, res, (pipeErr) => {
            const closedByClient = pipeErr && pipeErr.code === 'ERR_STREAM_PREMATURE_CLOSE';
            if (pipeErr && !(closedByClient && sent >= stat.size)) {
                console.warn(`[STREAM] Передача прервана клиентом на ${mb(sent)} из ${mb(stat.size)} МБ`);
            } else {
                // клиент мог закрыть соединение сразу после получения последнего байта: это не ошибка
                console.log(`[STREAM] Готово: ${mb(sent)} МБ за ${Date.now() - startedStream} мс`);
            }
        });
    });
}

use('router', async (req, res) => {
    const { method, pathname } = req;
    const secure = Boolean(req.socket.encrypted);

    if (pathname === '/') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed(res, ['GET', 'HEAD']);
        return sendText(res, 200, `=== ${secure ? 'HTTPS' : 'HTTP'} работает! ===\nГруппа: ${GROUP}\n`);
    }

    if (pathname === '/protocol') {                      // сравнение HTTP и HTTPS
        return send(res, 200, {
            protocol: secure ? 'https' : 'http',
            encrypted: secure,
            tlsVersion: secure ? req.socket.getProtocol() : null,
            cipher: secure ? req.socket.getCipher().name : null,
            port: req.socket.localPort,
            group: GROUP,
        });
    }

    if (pathname === '/middleware') {                    // показывает порядок работы middleware
        return send(res, 200, {
            registered: middleware.map((fn) => fn.mwName),
            thisRequestPassed: req.mwTrail,
            group: GROUP,
        });
    }

    if (pathname === '/boom') {                          // намеренная ошибка: ловится обработчиком ошибок
        throw new Error('Тестовая ошибка в middleware');
    }

    if (pathname === '/stream') return streamBigFile(req, res);

    if (pathname === '/metrics') {
        return send(res, 200, {
            group: GROUP,
            total: metrics.total,
            byMethod: metrics.byMethod,
            byStatus: metrics.byStatus,
            uptime: Math.round((Date.now() - startedAt) / 1000),
            cache: { size: cache.size, ...cacheStats },
        });
    }

    // небольшой API, чтобы было что кэшировать и инвалидировать
    if (pathname === '/api/students') {
        if (method === 'GET') {
            const list = req.query.group ? students.filter((s) => s.group === req.query.group) : students;
            return send(res, 200, list);
        }
        if (method === 'POST') {
            const body = await readJson(req);
            if (typeof body.name !== 'string' || body.name.trim() === '') {
                throw httpError(400, 'Поле "name" должно быть непустой строкой');
            }
            const student = { id: nextId++, name: body.name.trim(), group: body.group || GROUP };
            students.push(student);
            return send(res, 201, student);
        }
        return methodNotAllowed(res, ['GET', 'POST']);
    }

    const byId = pathname.match(/^\/api\/students\/(\d+)$/);
    if (byId) {
        const index = students.findIndex((s) => s.id === Number(byId[1]));
        if (method === 'GET') {
            if (index === -1) throw httpError(404, `Студент с id=${byId[1]} не найден`);
            return send(res, 200, students[index]);
        }
        if (method === 'DELETE') {
            if (index === -1) throw httpError(404, `Студент с id=${byId[1]} не найден`);
            const [removed] = students.splice(index, 1);
            return send(res, 200, { deleted: true, id: removed.id });
        }
        return methodNotAllowed(res, ['GET', 'DELETE']);
    }

    throw httpError(404, `Путь ${pathname} не найден`);
});

function ensureBigFile() {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(BIG_FILE) && fs.statSync(BIG_FILE).size === BIG_FILE_MB * 1024 * 1024) return;

    const block = crypto.randomBytes(1024 * 1024);
    const fd = fs.openSync(BIG_FILE, 'w');
    for (let i = 0; i < BIG_FILE_MB; i++) fs.writeSync(fd, block);
    fs.closeSync(fd);
    console.log(`[INFO] Создан файл для стриминга: ${BIG_FILE_MB} МБ`);
}

function attachErrorHandlers(server, label) {
    server.on('error', (err) => {                        // ошибка самого сервера (например, порт занят)
        if (err.code === 'EADDRINUSE') console.error(`[ERROR] ${label}: порт уже занят`);
        else console.error(`[ERROR] ${label}: ${err.message}`);
        process.exit(1);
    });

    server.on('clientError', (err, socket) => {          // некорректный запрос клиента
        console.warn(`[WARN] clientError (${label}): ${err.code || err.message}`);
        if (socket.writable && !socket.destroyed) {
            socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        } else {
            socket.destroy();
        }
    });
}

ensureBigFile();

const httpServer = http.createServer(handle);
attachErrorHandlers(httpServer, 'HTTP');

const tlsOptions = ensureCert();
let httpsServer = null;
if (tlsOptions) {
    httpsServer = https.createServer(tlsOptions, handle);
    attachErrorHandlers(httpsServer, 'HTTPS');
    httpsServer.on('tlsClientError', (err) => console.warn(`[WARN] TLS: ${err.message}`));
}

httpServer.listen(HTTP_PORT, () => {
    console.log(`[INFO] HTTP-сервер запущен на порту ${HTTP_PORT}`);
    if (httpsServer) {
        httpsServer.listen(HTTPS_PORT, () => {
            console.log(`[INFO] HTTPS-сервер запущен на порту ${HTTPS_PORT}`);
            console.log(`[INFO] Группа: ${GROUP}`);
            console.log(`[INFO] Middleware: ${middleware.map((fn) => fn.mwName).join(' -> ')}`);
        });
    } else {
        console.log('[WARN] HTTPS отключён: нет сертификата (запустите node gen-cert.js)');
        console.log(`[INFO] Группа: ${GROUP}`);
    }
});

let shuttingDown = false;

function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[INFO] Получен ${signal}, завершаю работу...`);

    const servers = [httpServer, httpsServer].filter(Boolean);
    let pending = servers.length + 1;                    // серверы + файл access.log
    const done = () => {
        if (--pending > 0) return;
        console.log(`[INFO] Сервер остановлен. Обработано запросов: ${metrics.total}`);
        process.exit(0);
    };

    servers.forEach((server) => {
        server.close(done);                              // перестаём принимать новые подключения
        if (server.closeIdleConnections) server.closeIdleConnections();
    });
    accessLog.end(done);

    // если кто-то держит соединение, через 2 секунды закрываем принудительно
    setTimeout(() => servers.forEach((s) => s.closeAllConnections && s.closeAllConnections()), 2000).unref();
    setTimeout(() => {
        console.error('[ERROR] Не удалось завершиться вовремя, принудительный выход');
        process.exit(1);
    }, 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
