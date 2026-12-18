const { EventEmitter } = require('node:events');
const WebSocket = require('ws');
const { TtlCache } = require('../../src/lib/cache');
const { Metrics } = require('../../src/lib/metrics');
const Mailer = require('../../src/lib/mailer');
const { createLogger } = require('../../src/logger');
const { resolveEvent, startUserChangeStream } = require('../../src/lib/changeStream');
const WsHub = require('../../src/lib/wsHub');

describe('TtlCache', () => {
  test('set/get, попадания, промахи и статистика', () => {
    const cache = new TtlCache({ ttlMs: 1000, max: 3 });
    expect(cache.get('missing')).toBeUndefined();
    cache.set('a', 1);
    expect(cache.get('a')).toBe(1);
    expect(cache.stats).toEqual({ size: 1, hits: 1, misses: 1, sets: 1, hitRate: 0.5 });
    cache.set('a', 2);
    expect(cache.get('a')).toBe(2);
    expect(cache.size).toBe(1);
    expect(new TtlCache().stats.hitRate).toBe(0);
  });

  test('истечение TTL и вытеснение старейшего элемента', () => {
    let now = 1000;
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    const cache = new TtlCache({ ttlMs: 100, max: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    now = 1050;
    expect(cache.get('a')).toBe(1);
    cache.set('c', 3);
    expect(cache.size).toBe(2);
    expect(cache.get('b')).toBeUndefined();
    now = 1200;
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBeUndefined();
    spy.mockRestore();
  });

  test('delete, invalidatePrefix и clear', () => {
    const cache = new TtlCache({ ttlMs: 1000 });
    cache.set('users:1', 1);
    cache.set('users:2', 2);
    cache.set('other', 3);
    expect(cache.invalidatePrefix('users:')).toBe(2);
    expect(cache.get('other')).toBe(3);
    expect(cache.delete('missing')).toBe(false);
    expect(cache.delete('other')).toBe(true);
    cache.set('x', 1);
    cache.clear();
    expect(cache.size).toBe(0);
  });
});

describe('Metrics', () => {
  test('snapshot агрегирует запросы и ошибки', () => {
    const metrics = new Metrics();
    metrics.record('GET', '/api/users', 200, 0.01);
    metrics.record('GET', '/api/users', 200, 0.01);
    metrics.record('POST', '/api/users', 400, 0.02);
    const snapshot = metrics.snapshot();
    expect(snapshot.requests).toEqual({
      total: 3,
      errors: 1,
      avgDurationMs: 13.33,
    });
    expect(snapshot.routes[0]).toMatchObject({
      method: 'GET',
      path: '/api/users',
      count: 2,
      avgDurationMs: 10,
      maxDurationMs: 10,
    });
    expect(snapshot.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(new Metrics().snapshot().requests.avgDurationMs).toBe(0);
  });

  test('prometheus формат и экранирование меток', () => {
    const metrics = new Metrics();
    metrics.record('GET', '/api/users', 200, 0.5);
    metrics.record('GET', '/api/"quoted"\\path', 500, 0.25);
    const text = metrics.prometheus();
    expect(text).toContain('# HELP http_requests_total Total HTTP requests');
    expect(text).toContain(
      'http_requests_total{method="GET",path="/api/users",status="200"} 1',
    );
    expect(text).toContain('path="/api/\\"quoted\\"\\\\path"');
    expect(text).toContain('http_request_duration_seconds_sum{method="GET",path="/api/users"} 0.500000');
    expect(text).toContain('http_request_duration_seconds_max{method="GET",path="/api/users"} 0.500000');
    expect(text).toContain('process_resident_memory_bytes');
    expect(text).toContain('app_uptime_seconds');
  });
});

describe('Mailer', () => {
  test('имитирует отправку писем и ведет журнал', async () => {
    const logger = { info: jest.fn() };
    const mailer = new Mailer({ logger });
    await mailer.sendWelcome({ name: 'Иван', email: 'ivan@example.com', group_name: 'ББМО-01-23' });
    await mailer.sendProfileUpdated({ name: 'Иван', email: 'ivan@example.com' });
    await mailer.send({ to: 'x@example.com', subject: 'Test', text: 'Body' });
    expect(mailer.sent).toBe(3);
    expect(mailer.outbox[0].subject).toContain('Добро пожаловать');
    expect(mailer.outbox[1].subject).toBe('Профиль обновлен');
    expect(logger.info).toHaveBeenCalledTimes(3);
  });

  test('ограничивает размер outbox, сохраняя счетчик отправленных', async () => {
    const logger = { info: jest.fn() };
    const mailer = new Mailer({ logger, maxOutbox: 2 });
    for (let index = 0; index < 4; index += 1) {
      await mailer.send({ to: `u${index}@example.com`, subject: 'S', text: 'T' });
    }
    expect(mailer.sent).toBe(4);
    expect(mailer.outbox).toHaveLength(2);
    expect(mailer.outbox[0].to).toBe('u2@example.com');
    expect(mailer.outbox[1].to).toBe('u3@example.com');
  });
});

describe('Logger', () => {
  test('формат json пишет структурированные записи', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const logger = createLogger({ format: 'json', serviceName: 'test-service' });
    logger.info('hello', { requestId: 1 });
    logger.warn('warn');
    logger.error('failed');
    logger.service('svc');
    logger.model('mdl');
    logger.auth('auth');
    expect(logSpy).toHaveBeenCalledTimes(5);
    const first = JSON.parse(logSpy.mock.calls[0][0]);
    expect(first).toMatchObject({ level: 'info', service: 'test-service', message: 'hello', requestId: 1 });
    expect(JSON.parse(logSpy.mock.calls[1][0]).level).toBe('warn');
    expect(JSON.parse(logSpy.mock.calls[2][0])).toMatchObject({ level: 'info', layer: 'service' });
    expect(JSON.parse(logSpy.mock.calls[3][0])).toMatchObject({ level: 'debug', layer: 'model' });
    expect(JSON.parse(logSpy.mock.calls[4][0])).toMatchObject({ level: 'info', layer: 'auth' });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  test('формат pretty и silent', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const pretty = createLogger({ format: 'pretty' });
    pretty.info('start', { port: 3005 });
    pretty.error('oops');
    expect(logSpy.mock.calls[0][0]).toContain('[INFO] start {"port":3005}');
    expect(errorSpy.mock.calls[0][0]).toContain('[ERROR] oops');

    logSpy.mockClear();
    errorSpy.mockClear();
    const silent = createLogger({ format: 'silent' });
    silent.info('ignored');
    silent.error('ignored');
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });
});

describe('Change Stream', () => {
  test('resolveEvent определяет тип события', () => {
    expect(resolveEvent({ operationType: 'insert' })).toBe('user.created');
    expect(resolveEvent({ operationType: 'delete' })).toBe('user.deleted');
    expect(resolveEvent({ operationType: 'update', fullDocument: { name: 'x' } })).toBe(
      'user.updated',
    );
    const now = new Date().toISOString();
    expect(
      resolveEvent({
        operationType: 'update',
        fullDocument: { deleted_at: now, updated_at: now },
      }),
    ).toBe('user.deleted');
    expect(resolveEvent({ operationType: 'replace' })).toBe('user.updated');
  });

  test('startUserChangeStream транслирует события в WebSocket и логирует ошибки', () => {
    const emitter = new EventEmitter();
    const watch = jest.fn(() => emitter);
    const db = { collection: jest.fn(() => ({ watch })) };
    const wsHub = { broadcast: jest.fn() };
    const logger = { info: jest.fn(), error: jest.fn() };
    const stream = startUserChangeStream({ db, wsHub, logger });
    expect(stream).toBe(emitter);
    expect(watch).toHaveBeenCalledTimes(1);
    expect(watch).toHaveBeenCalledWith(expect.any(Array), { fullDocument: 'updateLookup' });
    expect(logger.info).toHaveBeenCalledWith('Change Stream запущен (коллекция users)');

    emitter.emit('change', {
      operationType: 'insert',
      fullDocument: { _id: '1', email: 'a@example.com', password: 'hash' },
    });
    expect(wsHub.broadcast).toHaveBeenCalledWith('user.created', {
      _id: '1',
      email: 'a@example.com',
    });

    emitter.emit('change', { operationType: 'delete', documentKey: { _id: '2' } });
    expect(wsHub.broadcast).toHaveBeenLastCalledWith('user.deleted', { _id: '2' });

    emitter.emit('error', new Error('stream broke'));
    expect(logger.error).toHaveBeenCalledWith('Change Stream ошибка: stream broke');
  });

  test('WsHub рассылает уведомления подключенным клиентам', async () => {
    const logger = { info: jest.fn(), error: jest.fn() };
    const hub = new WsHub({ port: 0, logger });
    expect(hub.broadcast('user.created', { _id: '0' })).toBe(0);

    const port = await hub.start();
    expect(port).toBeGreaterThan(0);
    expect(await hub.start()).toBe(port);
    await expect(new WsHub({ port, logger }).start()).rejects.toBeTruthy();

    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    const messages = [];
    socket.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
    await new Promise((resolve) => socket.once('open', resolve));
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(hub.broadcast('user.created', { _id: '1' })).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(messages[0]).toMatchObject({ event: 'connected' });
    expect(messages.some((message) => message.event === 'user.created')).toBe(true);

    socket.terminate();
    await hub.stop();
    expect(logger.info).toHaveBeenCalled();
  });
});
