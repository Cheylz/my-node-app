
const http = require('http');

const GROUP = 'ББМО-01-23';
const PORT = 3000;
const MAX_BODY = 1024 * 1024;
const GROUP_RE = /^[А-ЯЁA-Z]{4}-\d{2}-\d{2}$/;   

const pad = (n) => String(n).padStart(2, '0');
function timestamp(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

let students = [
    { id: 1, name: 'Иван', group: 'ББМО-01-23' },
    { id: 2, name: 'Мария', group: 'ББМО-01-23' },
    { id: 3, name: 'Алексей', group: 'ББМО-02-23' },
];
let nextId = 4;

function sendJson(res, status, data) {
    const buf = Buffer.from(JSON.stringify(data, null, 2) + '\n', 'utf8');
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length });
    res.end(buf);
}

function sendText(res, status, text, headers = {}) {
    const buf = Buffer.from(text, 'utf8');
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': buf.length, ...headers });
    res.end(buf);
}

function httpError(status, message) {
    const err = new Error(message);
    err.status = status;
    return err;
}

function readBody(req, limit = MAX_BODY) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let exceeded = false;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > limit) { exceeded = true; chunks.length = 0; return; }
            chunks.push(chunk);
        });
        req.on('end', () => (exceeded ? reject(httpError(413, 'Payload Too Large')) : resolve(Buffer.concat(chunks))));
        req.on('error', reject);
    });
}

async function readJson(req) {
    const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') throw httpError(415, 'Нужен Content-Type: application/json');
    const raw = (await readBody(req)).toString('utf8');
    try {
        const data = JSON.parse(raw);
        if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error();
        return data;
    } catch {
        throw httpError(400, 'Тело запроса должно быть JSON-объектом');
    }
}

function validateStudent(body, partial = false) {
    const { name, group } = body;
    if (!partial && (name === undefined || group === undefined)) return 'Обязательные поля: name, group';
    if (name !== undefined && (typeof name !== 'string' || name.trim() === '')) return 'Поле "name" должно быть непустой строкой';
    if (group !== undefined && (typeof group !== 'string' || !GROUP_RE.test(group))) return 'Поле "group" должно быть в формате "ББМО-01-23"';
    return null;
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const routes = [];

function addRoute(method, pattern, handler) {
    const keys = [];
    const source = pattern
        .split('/')
        .map((segment) => {
            if (segment.startsWith(':')) {
                keys.push(segment.slice(1));
                return '([^/]+)';
            }
            return escapeRegex(segment);
        })
        .join('/');
    routes.push({ method, pattern, regex: new RegExp(`^${source}/?$`), keys, handler });
}

addRoute('GET', '/', ({ res }) => {
    sendJson(res, 200, {
        group: GROUP,
        routes: routes.map((r) => `${r.method} ${r.pattern}`),
    });
});

addRoute('GET', '/users/:id', ({ res, params }) => {
    sendJson(res, 200, { id: params.id });
});

addRoute('GET', '/users/:userId/posts/:postId', ({ res, params }) => {
    sendJson(res, 200, { userId: params.userId, postId: params.postId });
});

addRoute('GET', '/search', ({ res, query }) => {
    const q = query.q ?? '';
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
    const found = students.filter((s) => s.name.toLowerCase().includes(q.toLowerCase())).slice(0, limit);
    sendJson(res, 200, { query: { q, limit }, count: found.length, results: found });
});

addRoute('GET', '/api/students', ({ res, query }) => {
    const list = query.group ? students.filter((s) => s.group === query.group) : students;
    sendJson(res, 200, list);
});

addRoute('GET', '/api/students/:id', ({ res, params }) => {
    const student = students.find((s) => s.id === Number(params.id));
    if (!student) return sendJson(res, 404, { error: `Студент с id=${params.id} не найден`, status: 404 });
    sendJson(res, 200, student);
});

addRoute('POST', '/api/students', async ({ req, res }) => {
    const body = await readJson(req);
    const error = validateStudent(body);
    if (error) return sendJson(res, 400, { error, status: 400 });

    const student = { id: nextId++, name: body.name.trim(), group: body.group };
    students.push(student);
    sendJson(res, 201, student);
});

addRoute('PUT', '/api/students/:id', async ({ req, res, params }) => {
    const student = students.find((s) => s.id === Number(params.id));
    if (!student) return sendJson(res, 404, { error: `Студент с id=${params.id} не найден`, status: 404 });

    const body = await readJson(req);
    const error = validateStudent(body, true);
    if (error) return sendJson(res, 400, { error, status: 400 });

    if (body.name !== undefined) student.name = body.name.trim();
    if (body.group !== undefined) student.group = body.group;
    sendJson(res, 200, student);
});

addRoute('DELETE', '/api/students/:id', ({ res, params }) => {
    const id = Number(params.id);
    if (!students.some((s) => s.id === id)) {
        return sendJson(res, 404, { error: `Студент с id=${params.id} не найден`, status: 404 });
    }
    students = students.filter((s) => s.id !== id);
    sendJson(res, 200, { deleted: true, id });
});

async function dispatch(req, res) {
    
    let url;
    try {
        url = new URL('http://localhost' + req.url);
    } catch {
        return sendJson(res, 400, { error: 'Некорректный URL', status: 400 });
    }
    const query = Object.fromEntries(url.searchParams);

    const allowed = [];
    for (const route of routes) {
        const match = route.regex.exec(url.pathname);
        if (!match) continue;                       

        if (route.method !== req.method) {          
            allowed.push(route.method);
            continue;
        }

        const params = {};
        route.keys.forEach((key, i) => {
            try {
                params[key] = decodeURIComponent(match[i + 1]);   
            } catch {
                throw httpError(400, 'Некорректное кодирование в пути');
            }
        });
        return route.handler({ req, res, params, query, url });
    }

    if (allowed.length > 0) {                     
        return sendText(res, 405, '405 Method Not Allowed', { Allow: [...new Set(allowed)].join(', ') });
    }
    sendJson(res, 404, { error: `Путь ${url.pathname} не найден`, status: 404 });   
}

const server = http.createServer(async (req, res) => {
    res.on('finish', () => {
        console.log(`[${timestamp()}] [${GROUP}] ${req.method} ${req.url} ${res.statusCode}`);
    });

    try {
        await dispatch(req, res);
    } catch (err) {
        const status = err.status || 500;
        if (status === 500) console.error(`[ERROR] ${err.message}`);
        if (res.headersSent) return res.end();
        sendJson(res, status, { error: status === 500 ? 'Внутренняя ошибка сервера' : err.message, status });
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
