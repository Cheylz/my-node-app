const fs = require('fs');
const { HttpError } = require('./errors');

const pad = n => String(n).padStart(2, '0');
function formatDate(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function logger(req, res, next) {
    const start = new Date();
    res.on('finish', () => {
        console.log(`[${formatDate(start)}] ${req.method} ${req.originalUrl} ${res.statusCode} - ${Date.now() - start.getTime()}ms`);
    });
    next();
}

function createRateLimiter({ windowMs = 60 * 1000, limit = 100 } = {}) {
    const rateLimit = require('express-rate-limit');
    return rateLimit({
        windowMs,
        limit,
        standardHeaders: true,
        legacyHeaders: true,
        handler: (req, res, next) => next(new HttpError(429, 'Слишком много запросов, попробуйте позже')),
    });
}

const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function notFound(req, res, next) {
    next(new HttpError(404, 'Маршрут не найден'));
}

function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);

    let status = err.status || err.statusCode || 500;
    let message = err.message;

    if (err.type === 'entity.parse.failed') { status = 400; message = 'Невалидный JSON'; }
    if (err.type === 'entity.too.large') { status = 413; message = 'Слишком большое тело запроса'; }
    if (status >= 500) {
        console.error('Ошибка:', err);
        message = 'Внутренняя ошибка сервера';
    }
    res.status(status).json({ error: message, status });
}

const cacheStore = new Map();
function cache(ttlMs = 5 * 60 * 1000) {
    return (req, res, next) => {
        if (req.method !== 'GET') return next();
        const key = req.originalUrl;
        const hit = cacheStore.get(key);
        if (hit && hit.expires > Date.now()) {
            res.set('X-Cache', 'HIT');
            return res.json(hit.body);
        }
        res.set('X-Cache', 'MISS');
        const originalJson = res.json.bind(res);
        res.json = body => {
            if (res.statusCode === 200) cacheStore.set(key, { body, expires: Date.now() + ttlMs });
            return originalJson(body);
        };
        next();
    };
}
const clearCache = () => cacheStore.clear();

function logOperation(file, operation, details = '') {
    const line = `[${formatDate(new Date())}] ${operation} ${details}\n`;
    fs.appendFile(file, line, 'utf8', err => {
        if (err) console.error('Не удалось записать в лог:', err.message);
    });
}

module.exports = { logger, createRateLimiter, asyncHandler, notFound, errorHandler, cache, clearCache, logOperation, formatDate };
