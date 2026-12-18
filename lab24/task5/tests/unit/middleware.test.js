const Joi = require('joi');
const { HttpError } = require('../../src/errors');
const errorMiddleware = require('../../src/middleware/error');
const validationMiddleware = require('../../src/middleware/validation');
const {
  authMiddleware,
  requireRole,
  requireSelfOrAdmin,
} = require('../../src/middleware/auth');
const { TtlCache } = require('../../src/lib/cache');

function makeLogger() {
  return { error: jest.fn(), info: jest.fn() };
}

function makeCtx(overrides = {}) {
  return {
    method: 'GET',
    path: '/api/test',
    status: 200,
    body: undefined,
    headers: {},
    params: {},
    query: {},
    request: { body: undefined },
    state: {},
    set: jest.fn(),
    ...overrides,
  };
}

describe('errorMiddleware', () => {
  const logger = makeLogger();
  const middleware = errorMiddleware(logger);

  test('обрабатывает 404 без тела', async () => {
    const ctx = makeCtx({ status: 404, body: undefined });
    await middleware(ctx, async () => {});
    expect(ctx.status).toBe(404);
    expect(ctx.body).toEqual({ error: 'Not found', status: 404 });
  });

  test('обрабатывает HttpError с деталями', async () => {
    const ctx = makeCtx();
    await middleware(ctx, async () => {
      throw new HttpError(400, 'Validation failed', [{ field: 'name', message: 'bad' }]);
    });
    expect(ctx.status).toBe(400);
    expect(ctx.body).toEqual({
      error: 'Validation failed',
      status: 400,
      details: [{ field: 'name', message: 'bad' }],
    });
  });

  test('обрабатывает ошибки MongoDB 11000 и 121', async () => {
    const duplicate = makeCtx();
    await middleware(duplicate, async () => {
      const error = new Error('dup');
      error.code = 11000;
      throw error;
    });
    expect(duplicate.status).toBe(409);

    const schemaError = makeCtx();
    await middleware(schemaError, async () => {
      const error = new Error('schema');
      error.code = 121;
      throw error;
    });
    expect(schemaError.status).toBe(400);
    expect(schemaError.body.details[0].field).toBe('document');
  });

  test('обрабатывает ошибки multer', async () => {
    const tooBig = makeCtx();
    await middleware(tooBig, async () => {
      const error = new Error('too big');
      error.name = 'MulterError';
      error.code = 'LIMIT_FILE_SIZE';
      throw error;
    });
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.details[0].message).toContain('слишком большой');

    const other = makeCtx();
    await middleware(other, async () => {
      const error = new Error('multer');
      error.name = 'MulterError';
      error.code = 'LIMIT_UNEXPECTED_FILE';
      throw error;
    });
    expect(other.status).toBe(400);
    expect(other.body.details[0].message).toBe('ошибка загрузки файла');
  });

  test('неизвестная ошибка дает 500 и пишет лог', async () => {
    const localLogger = makeLogger();
    const ctx = makeCtx();
    await errorMiddleware(localLogger)(ctx, async () => {
      throw new Error('boom');
    });
    expect(ctx.status).toBe(500);
    expect(ctx.body).toEqual({ error: 'Internal server error', status: 500 });
    expect(localLogger.error).toHaveBeenCalled();
  });
});

describe('validationMiddleware', () => {
  const schema = Joi.object({
    name: Joi.string().min(2).required(),
    page: Joi.number().integer().min(1),
  });

  test('валидирует body, приводит типы и удаляет лишние поля', async () => {
    const ctx = makeCtx({ request: { body: { name: 'Иван', page: '2', extra: true } } });
    const next = jest.fn();
    await validationMiddleware(schema)(ctx, next);
    expect(ctx.state.validated).toEqual({ name: 'Иван', page: 2 });
    expect(next).toHaveBeenCalled();
  });

  test('возвращает 400 с деталями ошибок Joi', async () => {
    const ctx = makeCtx({ request: { body: { name: 'И' } } });
    await expect(validationMiddleware(schema)(ctx, async () => {})).rejects.toMatchObject({
      status: 400,
      details: [{ field: 'name' }],
    });
  });

  test('запрещает ключи NoSQL-инъекций в body, query и массивах', async () => {
    const ctxBody = makeCtx({ request: { body: { name: 'Иван', filter: { $ne: null } } } });
    await expect(
      validationMiddleware(Joi.object({}).unknown(true))(ctxBody, async () => {}),
    ).rejects.toMatchObject({
      status: 400,
      details: [{ field: 'filter.$ne' }],
    });

    const ctxDot = makeCtx({ request: { body: { 'a.b': 1 } } });
    await expect(
      validationMiddleware(Joi.object({}).unknown(true))(ctxDot, async () => {}),
    ).rejects.toMatchObject({ details: [{ field: 'a.b' }] });

    const ctxArray = makeCtx({ request: { body: { items: [{ $where: 'x' }] } } });
    await expect(
      validationMiddleware(Joi.object({}).unknown(true))(ctxArray, async () => {}),
    ).rejects.toMatchObject({ details: [{ field: 'items[0].$where' }] });
  });

  test('валидирует query и params', async () => {
    const querySchema = Joi.object({ page: Joi.number().integer().min(1) });
    const ctx = makeCtx({ query: { page: '0' } });
    await expect(
      validationMiddleware(querySchema, 'query')(ctx, async () => {}),
    ).rejects.toMatchObject({ status: 400, details: [{ field: 'page' }] });

    const okCtx = makeCtx({ query: { page: '3' } });
    await validationMiddleware(querySchema, 'query')(okCtx, async () => {});
    expect(okCtx.state.validated).toEqual({ page: 3 });

    const paramsSchema = Joi.object({ id: Joi.string().required() });
    const paramsCtx = makeCtx({ params: { id: 'abc' } });
    await validationMiddleware(paramsSchema, 'params')(paramsCtx, async () => {});
    expect(paramsCtx.state.validated).toEqual({ id: 'abc' });
  });
});

describe('auth middleware', () => {
  const tokenService = {
    verifyAccess: jest.fn(() => ({ userId: 'user-1', email: 'u@example.com', role: 'user' })),
  };

  beforeEach(() => {
    tokenService.verifyAccess.mockClear();
  });

  test('authMiddleware требует Bearer-токен', async () => {
    const ctx = makeCtx();
    await expect(authMiddleware(tokenService)(ctx, async () => {})).rejects.toMatchObject({
      status: 401,
    });

    const noBearer = makeCtx({ headers: { authorization: 'Basic abc' } });
    await expect(authMiddleware(tokenService)(noBearer, async () => {})).rejects.toMatchObject({
      status: 401,
    });

    const empty = makeCtx({ headers: { authorization: 'Bearer    ' } });
    await expect(authMiddleware(tokenService)(empty, async () => {})).rejects.toMatchObject({
      status: 401,
    });

    const ctxOk = makeCtx({ headers: { authorization: 'Bearer token' } });
    const next = jest.fn();
    await authMiddleware(tokenService)(ctxOk, next);
    expect(next).toHaveBeenCalled();
    expect(ctxOk.state.user).toEqual({
      userId: 'user-1',
      email: 'u@example.com',
      role: 'user',
    });
  });

  test('requireRole проверяет роль', async () => {
    await expect(requireRole('admin')(makeCtx(), async () => {})).rejects.toMatchObject({
      status: 401,
    });
    const userCtx = makeCtx({ state: { user: { role: 'user' } } });
    await expect(requireRole('admin')(userCtx, async () => {})).rejects.toMatchObject({
      status: 403,
    });
    const adminCtx = makeCtx({ state: { user: { role: 'admin' } } });
    const next = jest.fn();
    await requireRole('admin')(adminCtx, next);
    expect(next).toHaveBeenCalled();
  });

  test('requireSelfOrAdmin пускает владельца и админа', async () => {
    await expect(
      requireSelfOrAdmin()(makeCtx(), async () => {}),
    ).rejects.toMatchObject({ status: 401 });

    const other = makeCtx({
      params: { id: 'other' },
      state: { user: { userId: 'me', role: 'user' } },
    });
    await expect(requireSelfOrAdmin()(other, async () => {})).rejects.toMatchObject({
      status: 403,
    });

    const owner = makeCtx({
      params: { id: 'me' },
      state: { user: { userId: 'me', role: 'user' } },
    });
    const ownerNext = jest.fn();
    await requireSelfOrAdmin()(owner, ownerNext);
    expect(ownerNext).toHaveBeenCalled();

    const admin = makeCtx({
      params: { id: 'other' },
      state: { user: { userId: 'admin', role: 'admin' } },
    });
    const adminNext = jest.fn();
    await requireSelfOrAdmin()(admin, adminNext);
    expect(adminNext).toHaveBeenCalled();
  });
});

describe('SystemController', () => {
  const SystemController = require('../../src/controllers/systemController');

  function createSystemController(dbOverrides = {}) {
    const logger = makeLogger();
    const metrics = { prometheus: jest.fn(() => 'metric 1\n') };
    const cache = new TtlCache({ ttlMs: 1000 });
    cache.set('users:list', {});
    const db = {
      command: jest.fn().mockResolvedValue({ ok: 1 }),
      listCollections: jest.fn(() => ({ toArray: jest.fn().mockResolvedValue([{ name: 'users' }]) })),
      ...dbOverrides,
    };
    const controller = new SystemController({
      db,
      metrics,
      cache,
      config: {
        version: '1.0.0',
        serviceName: 'lab24-users-api',
        port: 3005,
        uploadsDir: require('node:os').tmpdir(),
      },
      logger,
    });
    return { controller, db, metrics, logger, cache };
  }

  test('health возвращает ok и 503 при недоступной БД', async () => {
    const { controller } = createSystemController();
    const okCtx = makeCtx();
    await controller.health(okCtx);
    expect(okCtx.status).toBe(200);
    expect(okCtx.body).toMatchObject({ status: 'ok', db: 'connected' });

    const { controller: failing, logger } = createSystemController({
      command: jest.fn().mockRejectedValue(new Error('down')),
    });
    const failCtx = makeCtx();
    await failing.health(failCtx);
    expect(failCtx.status).toBe(503);
    expect(failCtx.body).toMatchObject({ status: 'error', db: 'disconnected' });
    expect(logger.error).toHaveBeenCalled();
  });

  test('ready возвращает готовность и 503 при ошибке', async () => {
    const { controller } = createSystemController();
    const ctx = makeCtx();
    await controller.ready(ctx);
    expect(ctx.body).toMatchObject({
      status: 'ready',
      db: 'connected',
      collections: ['users'],
      version: '1.0.0',
    });
    expect(ctx.body.cache.hits).toBe(0);

    const { controller: failing } = createSystemController({
      command: jest.fn().mockRejectedValue(new Error('down')),
    });
    const failCtx = makeCtx();
    await failing.ready(failCtx);
    expect(failCtx.status).toBe(503);
    expect(failCtx.body.status).toBe('not ready');
  });

  test('metrics и swagger-эндпоинты', async () => {
    const { controller, metrics } = createSystemController();
    const metricsCtx = makeCtx();
    await controller.metricsEndpoint(metricsCtx);
    expect(metricsCtx.body).toBe('metric 1\n');
    expect(metricsCtx.set).toHaveBeenCalledWith(
      'Content-Type',
      'text/plain; version=0.0.4; charset=utf-8',
    );
    expect(metrics.prometheus).toHaveBeenCalled();

    const docsCtx = makeCtx();
    await controller.apiDocs(docsCtx);
    expect(docsCtx.body).toContain('SwaggerUIBundle');

    const openapiCtx = makeCtx();
    await controller.openapi(openapiCtx);
    expect(openapiCtx.body.openapi).toBe('3.0.3');
    expect(openapiCtx.body.paths['/api/users']).toBeTruthy();

    const cssCtx = makeCtx({ params: { file: 'swagger-ui.css' } });
    await controller.swaggerAsset(cssCtx);
    expect(cssCtx.set).toHaveBeenCalledWith('Content-Type', 'text/css; charset=utf-8');

    const missingCtx = makeCtx({ params: { file: 'unknown.txt' } });
    await expect(controller.swaggerAsset(missingCtx)).rejects.toMatchObject({ status: 404 });
  });

  test('rate limiting: лимит, 429, Retry-After и сброс окна', async () => {
    const security = require('../../src/middleware/security');
    expect(security.SECURITY_HEADERS['X-Content-Type-Options']).toBe('nosniff');

    let now = 100000;
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    const middleware = security.rateLimitMiddleware({ windowMs: 60000, max: 2 });

    const first = makeCtx({ ip: '127.0.0.1' });
    const next = jest.fn();
    await middleware(first, next);
    expect(first.set).toHaveBeenCalledWith('X-RateLimit-Remaining', '1');

    const second = makeCtx({ ip: '127.0.0.1' });
    await middleware(second, next);
    expect(second.set).toHaveBeenCalledWith('X-RateLimit-Remaining', '0');

    const third = makeCtx({ ip: '127.0.0.1' });
    await expect(middleware(third, next)).rejects.toMatchObject({ status: 429 });
    expect(third.set).toHaveBeenCalledWith('Retry-After', '60');

    now += 61000;
    const fourth = makeCtx({ ip: '127.0.0.1' });
    await middleware(fourth, next);
    expect(fourth.set).toHaveBeenCalledWith('X-RateLimit-Remaining', '1');
    spy.mockRestore();
  });

  test('securityHeaders и corsMiddleware', async () => {
    const security = require('../../src/middleware/security');
    const headersCtx = makeCtx();
    const next = jest.fn();
    await security.securityHeadersMiddleware()(headersCtx, next);
    expect(headersCtx.set).toHaveBeenCalledWith('X-Frame-Options', 'DENY');
    expect(headersCtx.set).toHaveBeenCalledWith('Referrer-Policy', 'no-referrer');
    expect(next).toHaveBeenCalled();

    const cors = security.corsMiddleware(['http://localhost:5173']);

    const noOrigin = makeCtx();
    await cors(noOrigin, next);
    expect(noOrigin.set).toHaveBeenCalledWith('Vary', 'Origin');

    const allowed = makeCtx({ headers: { origin: 'http://localhost:5173' } });
    await cors(allowed, next);
    expect(allowed.set).toHaveBeenCalledWith(
      'Access-Control-Allow-Origin',
      'http://localhost:5173',
    );

    const denied = makeCtx({ headers: { origin: 'http://evil.example' } });
    await expect(cors(denied, next)).rejects.toMatchObject({ status: 403 });

    const preflight = makeCtx({
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:5173' },
    });
    await cors(preflight, next);
    expect(preflight.status).toBe(204);
  });

  test('avatarFile отдает существующий файл и 404 для остальных', async () => {
    const fsp = require('node:fs/promises');
    const os = require('node:os');
    const path = require('node:path');
    const uploadsDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'lab24-sys-'));
    await fsp.mkdir(path.join(uploadsDir, 'avatars'), { recursive: true });
    await fsp.writeFile(path.join(uploadsDir, 'avatars', '507f1f77bcf86cd799439011.png'), 'img');

    const { controller } = createSystemController();
    const local = new SystemController({
      db: createSystemController().db,
      metrics: { prometheus: () => '' },
      cache: { stats: {} },
      config: { version: '1.0.0', serviceName: 'x', port: 3005, uploadsDir },
      logger: makeLogger(),
    });
    void controller;

    const okCtx = makeCtx({ params: { file: '507f1f77bcf86cd799439011.png' } });
    await local.avatarFile(okCtx);
    expect(okCtx.body.toString()).toBe('img');
    expect(okCtx.set).toHaveBeenCalledWith('Content-Type', 'image/png');

    const badName = makeCtx({ params: { file: 'bad.txt' } });
    await expect(local.avatarFile(badName)).rejects.toMatchObject({ status: 404 });

    const missing = makeCtx({ params: { file: '507f1f77bcf86cd799439012.png' } });
    await expect(local.avatarFile(missing)).rejects.toMatchObject({ status: 404 });

    await fsp.rm(uploadsDir, { recursive: true, force: true });
  });
});
