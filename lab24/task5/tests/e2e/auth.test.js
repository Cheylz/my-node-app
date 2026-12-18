const WebSocket = require('ws');
const {
  auth,
  connectWs,
  createTestContext,
  http,
  login,
  sleep,
  waitForEvent,
} = require('../helpers/context');

function decodeToken(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}

describe('E2E: авторизация, WebSocket-уведомления и Change Stream', () => {
  let ctx;
  let socket;
  let wsPort;
  let adminTokens;

  beforeAll(async () => {
    ctx = await createTestContext({
      seed: true,
      seedCount: 2,
      overrides: { rateLimitMax: 100000 },
    });
    wsPort = await ctx.startRealtime();
    const admin = await login(ctx.app, 'admin@example.com', 'admin123');
    expect(admin.status).toBe(200);
    adminTokens = admin.body;
    socket = await connectWs(`ws://127.0.0.1:${wsPort}`, adminTokens.accessToken);
    await sleep(100);
  });

  afterAll(async () => {
    if (socket) {
      socket.terminate();
    }
    await ctx.close();
  });

  test('WebSocket отклоняет подключение без валидного токена', async () => {
    const status = await new Promise((resolve, reject) => {
      const unauthorized = new WebSocket(`ws://127.0.0.1:${wsPort}`);
      unauthorized.once('unexpected-response', (request, response) => {
        void request;
        resolve(response.statusCode);
      });
      unauthorized.once('open', () => reject(new Error('WebSocket не должен открываться')));
      unauthorized.once('error', () => {});
    });
    expect(status).toBe(401);
  });

  test('WebSocket отправляет приветственное событие', async () => {
    const extra = new WebSocket(
      `ws://127.0.0.1:${wsPort}?token=${encodeURIComponent(adminTokens.accessToken)}`,
    );
    const welcomePromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebSocket welcome timeout')), 10000);
      extra.on('message', (raw) => {
        const message = JSON.parse(raw.toString());
        if (message.event === 'connected') {
          clearTimeout(timer);
          resolve(message);
        }
      });
      extra.on('error', reject);
    });
    const welcome = await welcomePromise;
    expect(welcome.message).toBe('WebSocket подключен');
    extra.terminate();
  });

  test('регистрация, обновление и soft delete приходят в WebSocket через Change Stream', async () => {
    const email = 'e2e.ws@example.com';
    const createdPromise = waitForEvent(
      socket,
      (message) => message.event === 'user.created' && message.data.email === email,
    );

    const register = await http(ctx.app).post('/api/auth/register').send({
      name: 'E2E Пользователь',
      email,
      password: 'secret123',
      group_name: 'ББМО-02-23',
      age: 21,
      course: 2,
    });
    expect(register.status).toBe(201);
    expect(register.body.data).toMatchObject({ email, role: 'user' });
    expect(register.body.accessToken).toBeTruthy();
    expect(register.body.refreshToken).toBeTruthy();

    const createdEvent = await createdPromise;
    expect(createdEvent.data.password).toBeUndefined();
    expect(createdEvent.data.name).toBe('E2E Пользователь');
    expect(createdEvent.data.deleted_at).toBeNull();
    expect(
      ctx.application.mailer.outbox.some((message) => message.to === email),
    ).toBe(true);

    const newId = register.body.data.userId;
    const newToken = register.body.accessToken;

    const updatedPromise = waitForEvent(
      socket,
      (message) =>
        message.event === 'user.updated' &&
        message.data._id === newId &&
        message.data.age === 25,
    );
    const update = await http(ctx.app)
      .put(`/api/users/${newId}`)
      .set(auth(newToken))
      .send({ age: 25 });
    expect(update.status).toBe(200);
    expect(update.body.data.age).toBe(25);
    const updatedEvent = await updatedPromise;
    expect(updatedEvent.data.password).toBeUndefined();

    const deletedPromise = waitForEvent(
      socket,
      (message) => message.event === 'user.deleted' && message.data._id === newId,
    );
    const remove = await http(ctx.app)
      .delete(`/api/users/${newId}`)
      .set(auth(newToken));
    expect(remove.status).toBe(200);
    const deletedEvent = await deletedPromise;
    expect(deletedEvent.data._id).toBe(newId);
    expect(deletedEvent.data.deleted_at).toBeTruthy();

    const afterDelete = await http(ctx.app).get(`/api/users/${newId}`);
    expect(afterDelete.status).toBe(404);
  });

  test('полный цикл логина, refresh-ротации и logout', async () => {
    const loginResult = await login(ctx.app, 'user1@example.com', 'user123');
    expect(loginResult.status).toBe(200);
    expect(loginResult.body.expiresIn).toBe(900);
    const first = loginResult.body;
    const payload = decodeToken(first.accessToken);
    expect(payload.email).toBe('user1@example.com');
    expect(payload.role).toBe('user');

    const me = await http(ctx.app)
      .get(`/api/users/${payload.userId}`)
      .set(auth(first.accessToken));
    expect(me.status).toBe(200);

    const refreshed = await http(ctx.app)
      .post('/api/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.refreshToken).not.toBe(first.refreshToken);

    const oldRefresh = await http(ctx.app)
      .post('/api/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(oldRefresh.status).toBe(401);

    const afterRefresh = await http(ctx.app)
      .get('/api/users?limit=1')
      .set(auth(refreshed.body.accessToken));
    expect(afterRefresh.status).toBe(200);

    const logout = await http(ctx.app)
      .post('/api/auth/logout')
      .send({ refreshToken: refreshed.body.refreshToken });
    expect(logout.status).toBe(200);
    expect(logout.body).toEqual({ data: { loggedOut: true } });

    const refreshAfterLogout = await http(ctx.app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refreshed.body.refreshToken });
    expect(refreshAfterLogout.status).toBe(401);
  });

  test('ошибки авторизации и валидации', async () => {
    const wrongPassword = await login(ctx.app, 'user1@example.com', 'wrong-password');
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error).toBe('Invalid credentials');

    const unknownUser = await login(ctx.app, 'nobody@example.com', 'whatever');
    expect(unknownUser.status).toBe(401);

    const duplicate = await http(ctx.app).post('/api/auth/register').send({
      name: 'Дубликат Админа',
      email: 'admin@example.com',
      password: 'secret123',
    });
    expect(duplicate.status).toBe(409);

    const invalidRegister = await http(ctx.app).post('/api/auth/register').send({
      name: 'Н',
      email: 'bad-email',
      password: '123',
    });
    expect(invalidRegister.status).toBe(400);
    expect(invalidRegister.body.details.length).toBeGreaterThanOrEqual(3);

    const missingBody = await http(ctx.app).post('/api/auth/login').send({});
    expect(missingBody.status).toBe(400);

    const noToken = await http(ctx.app).post('/api/users').send({
      name: 'Без Токена',
      email: 'no.token@example.com',
      group_name: 'ББМО-01-23',
      age: 20,
    });
    expect(noToken.status).toBe(401);

    const badToken = await http(ctx.app)
      .post('/api/users')
      .set(auth('bad.token.value'))
      .send({
        name: 'Плохой Токен',
        email: 'bad.token@example.com',
        group_name: 'ББМО-01-23',
        age: 20,
      });
    expect(badToken.status).toBe(401);

    const userTokens = await login(ctx.app, 'user1@example.com', 'user123');
    const forbiddenAdmin = await http(ctx.app)
      .get('/api/admin/users')
      .set(auth(userTokens.body.accessToken));
    expect(forbiddenAdmin.status).toBe(403);

    const adminTokens = await login(ctx.app, 'admin@example.com', 'admin123');
    const allowedAdmin = await http(ctx.app)
      .get('/api/admin/users?limit=1')
      .set(auth(adminTokens.body.accessToken));
    expect(allowedAdmin.status).toBe(200);
  });

  test('health и metrics отражают реальный трафик', async () => {
    const health = await http(ctx.app).get('/health');
    expect(health.status).toBe(200);
    expect(health.body).toMatchObject({ status: 'ok', db: 'connected' });

    const ready = await http(ctx.app).get('/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe('ready');

    const metrics = await http(ctx.app).get('/metrics');
    expect(metrics.status).toBe(200);
    expect(metrics.text).toContain(
      'http_requests_total{method="POST",path="/api/auth/login",status="200"}',
    );
    expect(metrics.text).toContain(
      'http_requests_total{method="GET",path="/api/users/:id",status="200"}',
    );
  });
});
