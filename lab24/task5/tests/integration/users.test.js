const { ObjectId } = require('mongodb');
const {
  auth,
  createTestContext,
  http,
  login,
  loginTokens,
} = require('../helpers/context');

function decodeToken(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}

function binaryParser(response, callback) {
  response.setEncoding('binary');
  let data = '';
  response.on('data', (chunk) => {
    data += chunk;
  });
  response.on('end', () => callback(null, Buffer.from(data, 'binary')));
}

describe('Users REST API (integration)', () => {
  let ctx;
  let adminTokens;
  let userTokens;
  let adminId;
  let userId;

  beforeAll(async () => {
    ctx = await createTestContext({
      seed: true,
      seedCount: 8,
      overrides: { rateLimitMax: 100000, avatarMaxBytes: 64 },
    });
    adminTokens = await loginTokens(ctx.app, 'admin@example.com', 'admin123');
    userTokens = await loginTokens(ctx.app, 'user1@example.com', 'user123');
    adminId = decodeToken(adminTokens.accessToken).userId;
    userId = decodeToken(userTokens.accessToken).userId;
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('Системные эндпоинты и мониторинг', () => {
    test('GET /health возвращает статус, uptime, db и заголовки', async () => {
      const response = await http(ctx.app).get('/health');
      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');
      expect(response.body.db).toBe('connected');
      expect(typeof response.body.uptime).toBe('number');
      const groupHeader = Buffer.from(response.headers['x-group'], 'latin1').toString('utf8');
      expect(groupHeader).toBe('ББМО-01-23');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['content-security-policy']).toContain("default-src 'self'");
      expect(response.headers['content-security-policy']).toContain(
        "script-src 'self' 'unsafe-inline'",
      );
      expect(response.headers['strict-transport-security']).toContain('max-age=');
      expect(response.headers['x-ratelimit-limit']).toBe('100000');
    });

    test('GET /ready возвращает коллекции и статистику кеша', async () => {
      const response = await http(ctx.app).get('/ready');
      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ready');
      expect(response.body.collections).toContain('users');
      expect(response.body.service).toBe('lab24-users-api');
      expect(response.body.cache).toHaveProperty('hits');
    });

    test('GET /metrics отдает Prometheus-формат', async () => {
      const response = await http(ctx.app).get('/metrics');
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('text/plain');
      expect(response.text).toContain('# HELP http_requests_total');
      expect(response.text).toContain('http_requests_total{method="GET",path="/health"');
      expect(response.text).toContain('process_resident_memory_bytes');
      expect(response.text).toContain('app_uptime_seconds');
    });

    test('Swagger UI, OpenAPI-спецификация и статические ассеты', async () => {
      const docs = await http(ctx.app).get('/api-docs');
      expect(docs.status).toBe(200);
      expect(docs.headers['content-type']).toContain('text/html');
      expect(docs.text).toContain('SwaggerUIBundle');
      expect(docs.text).toContain('/api-docs/swagger-ui.css');

      const spec = await http(ctx.app).get('/api-docs/openapi.json');
      expect(spec.status).toBe(200);
      expect(spec.body.openapi).toBe('3.0.3');
      expect(spec.body.info.title).toContain('Users REST API');
      expect(spec.body.paths['/api/users'].get).toBeTruthy();
      expect(spec.body.paths['/api/auth/login'].post).toBeTruthy();
      expect(spec.body.components.securitySchemes.bearerAuth).toBeTruthy();

      const css = await http(ctx.app).get('/api-docs/swagger-ui.css');
      expect(css.status).toBe(200);
      expect(css.headers['content-type']).toContain('text/css');

      const bundle = await http(ctx.app).get('/api-docs/swagger-ui-bundle.js');
      expect(bundle.status).toBe(200);
      expect(bundle.headers['content-type']).toContain('javascript');

      const missing = await http(ctx.app).get('/api-docs/unknown-file.js');
      expect(missing.status).toBe(404);
      expect(missing.body).toEqual({ error: 'Not found', status: 404 });
    });
  });

  describe('Чтение, пагинация, фильтры, поиск, статистика, кеш', () => {
    test('список пользователей с пагинацией и без паролей', async () => {
      const response = await http(ctx.app).get('/api/users');
      expect(response.status).toBe(200);
      expect(response.body.pagination).toEqual({
        total: 10,
        page: 1,
        limit: 10,
        pages: 1,
      });
      expect(response.body.data).toHaveLength(10);
      for (const item of response.body.data) {
        expect(item.password).toBeUndefined();
      }
    });

    test('фильтры, сортировка и валидация query', async () => {
      const created = [];
      const payloads = [
        { name: 'Фильтр Один', email: 'filter1@example.com', group_name: 'ББМО-01-23', age: 20, course: 2 },
        { name: 'Фильтр Два', email: 'filter2@example.com', group_name: 'ББМО-01-23', age: 23, course: 2 },
        { name: 'Фильтр Три', email: 'filter3@example.com', group_name: 'ББМО-01-23', age: 26, course: 2 },
        { name: 'Фильтр Четыре', email: 'filter4@example.com', group_name: 'ББМО-02-23', age: 19, course: 1 },
      ];
      for (const payload of payloads) {
        const response = await http(ctx.app)
          .post('/api/users')
          .set(auth(adminTokens.accessToken))
          .send(payload);
        expect(response.status).toBe(201);
        created.push(response.body.data);
      }

      const filtered = await http(ctx.app).get(
        `/api/users?group_name=${encodeURIComponent('ББМО-01-23')}&course=2&age_min=21&age_max=25&sort=age`,
      );
      expect(filtered.status).toBe(200);
      expect(filtered.body.pagination.total).toBe(1);
      expect(filtered.body.data[0].email).toBe('filter2@example.com');

      const page2 = await http(ctx.app).get('/api/users?page=2&limit=4&sort=name');
      expect(page2.body.pagination).toEqual({ total: 14, page: 2, limit: 4, pages: 4 });
      const names = page2.body.data.map((item) => item.name);
      const sorted = [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      expect(names).toEqual(sorted);

      const badPage = await http(ctx.app).get('/api/users?page=0');
      expect(badPage.status).toBe(400);
      expect(badPage.body).toMatchObject({
        error: 'Validation failed',
        status: 400,
        details: [{ field: 'page', message: 'должно быть больше 0' }],
      });
      expect(
        Buffer.from(badPage.headers['x-group'], 'latin1').toString('utf8'),
      ).toBe('ББМО-01-23');

      const badSort = await http(ctx.app).get('/api/users?sort=password');
      expect(badSort.status).toBe(400);
      expect(badSort.body.details[0].field).toBe('sort');

      const badRange = await http(ctx.app).get('/api/users?age_min=30&age_max=20');
      expect(badRange.status).toBe(400);
      expect(badRange.body.details[0].field).toBe('age_min');
    });

    test('поиск, статистика и инвалидация кеша после изменений', async () => {
      const created = await http(ctx.app)
        .post('/api/users')
        .set(auth(adminTokens.accessToken))
        .send({
          name: 'Зиновий Поисковый',
          email: 'zinoviy.search@example.com',
          group_name: 'ББМО-03-23',
          age: 22,
          course: 3,
        });
      expect(created.status).toBe(201);

      const search = await http(ctx.app).get(
        `/api/users/search?q=${encodeURIComponent('Зиновий')}`,
      );
      expect(search.status).toBe(200);
      expect(search.body.found).toBeGreaterThanOrEqual(1);
      expect(search.body.data[0].name).toBe('Зиновий Поисковый');
      expect(typeof search.body.data[0].score).toBe('number');

      const listSearch = await http(ctx.app).get(
        `/api/users?search=${encodeURIComponent('Зиновий')}`,
      );
      expect(listSearch.status).toBe(200);
      expect(listSearch.body.pagination.total).toBeGreaterThanOrEqual(1);

      const badSearch = await http(ctx.app).get('/api/users/search?q=a');
      expect(badSearch.status).toBe(400);
      expect(badSearch.body.details[0].field).toBe('q');

      const stats = await http(ctx.app).get('/api/users/stats');
      expect(stats.status).toBe(200);
      expect(stats.body.total).toBe(15);
      expect(typeof stats.body.averageAge).toBe('number');
      expect(stats.body.byGroup['ББМО-01-23']).toBeGreaterThanOrEqual(3);
      expect(stats.body.byCourse['2']).toBeGreaterThanOrEqual(3);

      const ready = await http(ctx.app).get('/ready');
      const hitsBefore = ready.body.cache.hits;
      await http(ctx.app).get('/api/users/stats');
      const readyAfter = await http(ctx.app).get('/ready');
      expect(readyAfter.body.cache.hits).toBe(hitsBefore + 1);

      const listBefore = await http(ctx.app).get('/api/users?limit=1');
      const totalBefore = listBefore.body.pagination.total;
      const newUser = await http(ctx.app)
        .post('/api/users')
        .set(auth(adminTokens.accessToken))
        .send({
          name: 'Кеш Проверка',
          email: 'cache.check@example.com',
          group_name: 'ББМО-02-23',
          age: 24,
          course: 1,
        });
      expect(newUser.status).toBe(201);
      const listAfter = await http(ctx.app).get('/api/users?limit=1');
      expect(listAfter.body.pagination.total).toBe(totalBefore + 1);
    });

    test('экспорт CSV и JSON', async () => {
      const csv = await http(ctx.app).get('/api/users/export?format=csv&limit=100');
      expect(csv.status).toBe(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.headers['content-disposition']).toContain('users.csv');
      expect(csv.text.charCodeAt(0)).toBe(0xfeff);
      expect(csv.text).toContain('_id,name,email,group_name,age,course,role');
      expect(csv.text).not.toContain('password');
      expect(Buffer.from(csv.headers['x-group'], 'latin1').toString('utf8')).toBe('ББМО-01-23');

      const json = await http(ctx.app).get('/api/users/export?format=json');
      expect(json.status).toBe(200);
      expect(json.headers['content-type']).toContain('application/json');
      expect(json.headers['content-disposition']).toContain('users.json');
      expect(json.body.total).toBeGreaterThan(0);
      expect(Array.isArray(json.body.data)).toBe(true);
      expect(json.body.data[0].password).toBeUndefined();

      const badFormat = await http(ctx.app).get('/api/users/export?format=xml');
      expect(badFormat.status).toBe(400);
      expect(badFormat.body.details[0].field).toBe('format');
    });

    test('импорт JSON: авторизация, валидация, дубликаты, успех', async () => {
      const withoutAuth = await http(ctx.app)
        .post('/api/users/import')
        .send({ users: [] });
      expect(withoutAuth.status).toBe(401);

      const asUser = await http(ctx.app)
        .post('/api/users/import')
        .set(auth(userTokens.accessToken))
        .send({
          users: [
            {
              name: 'Запрещенный Импорт',
              email: 'forbidden.import@example.com',
              group_name: 'ББМО-01-23',
              age: 20,
            },
          ],
        });
      expect(asUser.status).toBe(403);

      const empty = await http(ctx.app)
        .post('/api/users/import')
        .set(auth(adminTokens.accessToken))
        .send({ users: [] });
      expect(empty.status).toBe(400);
      expect(empty.body.details[0].field).toBe('users');

      const invalid = await http(ctx.app)
        .post('/api/users/import')
        .set(auth(adminTokens.accessToken))
        .send({ users: [{ name: 'Один', email: 'not-an-email' }] });
      expect(invalid.status).toBe(400);
      expect(invalid.body.details.some((detail) => detail.field === 'users.0.email')).toBe(true);

      const internalDuplicate = await http(ctx.app)
        .post('/api/users/import')
        .set(auth(adminTokens.accessToken))
        .send({
          users: [
            {
              name: 'Дубль Один',
              email: 'import.dup@example.com',
              group_name: 'ББМО-01-23',
              age: 20,
            },
            {
              name: 'Дубль Два',
              email: 'import.dup@example.com',
              group_name: 'ББМО-01-23',
              age: 21,
            },
          ],
        });
      expect(internalDuplicate.status).toBe(409);
      expect(internalDuplicate.body.details[0].field).toBe('users.1.email');

      const payload = {
        users: [
          {
            name: 'Импорт Первый',
            email: 'import.one@example.com',
            group_name: 'ББМО-01-23',
            age: 19,
            course: 1,
            password: 'import123',
          },
          {
            name: 'Импорт Второй',
            email: 'import.two@example.com',
            group_name: 'ББМО-02-23',
            age: 22,
            course: 2,
          },
        ],
      };
      const imported = await http(ctx.app)
        .post('/api/users/import')
        .set(auth(adminTokens.accessToken))
        .send(payload);
      expect(imported.status).toBe(201);
      expect(imported.body).toEqual({ imported: 2, total: 2 });

      const loginImported = await login(ctx.app, 'import.one@example.com', 'import123');
      expect(loginImported.status).toBe(200);

      const again = await http(ctx.app)
        .post('/api/users/import')
        .set(auth(adminTokens.accessToken))
        .send({ users: [payload.users[0]] });
      expect(again.status).toBe(409);
      expect(again.body.details[0].message).toContain('import.one@example.com');
    });
  });

  describe('CRUD, права доступа и soft delete', () => {
    test('создание, валидация, дубликаты, чтение', async () => {
      const noAuth = await http(ctx.app).post('/api/users').send({
        name: 'Без Токена',
        email: 'noauth@example.com',
        group_name: 'ББМО-01-23',
        age: 20,
      });
      expect(noAuth.status).toBe(401);

      const invalid = await http(ctx.app)
        .post('/api/users')
        .set(auth(userTokens.accessToken))
        .send({ name: 'П', email: 'invalid' });
      expect(invalid.status).toBe(400);
      expect(invalid.body.details.map((detail) => detail.field).sort()).toEqual([
        'age',
        'email',
        'group_name',
        'name',
      ]);

      const created = await http(ctx.app)
        .post('/api/users')
        .set(auth(userTokens.accessToken))
        .send({
          name: 'CRUD Пользователь',
          email: 'crud.user@example.com',
          group_name: 'ББМО-01-23',
          age: 20,
          course: 2,
          password: 'crud12345',
        });
      expect(created.status).toBe(201);
      expect(created.body.data.email).toBe('crud.user@example.com');
      expect(created.body.data.avatar).toBeNull();
      expect(created.body.data.password).toBeUndefined();
      expect(created.body.data.deleted_at).toBeNull();

      const duplicate = await http(ctx.app)
        .post('/api/users')
        .set(auth(userTokens.accessToken))
        .send({
          name: 'CRUD Дубль',
          email: 'crud.user@example.com',
          group_name: 'ББМО-01-23',
          age: 21,
        });
      expect(duplicate.status).toBe(409);

      const byId = await http(ctx.app).get(`/api/users/${created.body.data._id}`);
      expect(byId.status).toBe(200);
      expect(byId.body.data._id).toBe(created.body.data._id);

      const notFound = await http(ctx.app).get('/api/users/999');
      expect(notFound.status).toBe(404);
      const missingObjectId = await http(ctx.app).get('/api/users/000000000000000000000000');
      expect(missingObjectId.status).toBe(404);
    });

    test('обновление: владелец, админ, запреты, 404, 409', async () => {
      const created = await http(ctx.app)
        .post('/api/users')
        .set(auth(adminTokens.accessToken))
        .send({
          name: 'Цель Обновления',
          email: 'target.update@example.com',
          group_name: 'ББМО-01-23',
          age: 20,
          course: 1,
        });
      const targetId = created.body.data._id;

      const forbidden = await http(ctx.app)
        .put(`/api/users/${targetId}`)
        .set(auth(userTokens.accessToken))
        .send({ age: 30 });
      expect(forbidden.status).toBe(403);

      const emptyBody = await http(ctx.app)
        .put(`/api/users/${targetId}`)
        .set(auth(adminTokens.accessToken))
        .send({});
      expect(emptyBody.status).toBe(400);
      expect(emptyBody.body.details[0].message).toBe('нужно хотя бы одно поле');

      const updatedByAdmin = await http(ctx.app)
        .put(`/api/users/${targetId}`)
        .set(auth(adminTokens.accessToken))
        .send({ age: 23, course: 3, password: 'newpass1' });
      expect(updatedByAdmin.status).toBe(200);
      expect(updatedByAdmin.body.data.age).toBe(23);
      expect(updatedByAdmin.body.data.course).toBe(3);
      expect(updatedByAdmin.body.data.password).toBeUndefined();

      const loginWithNewPassword = await login(
        ctx.app,
        'target.update@example.com',
        'newpass1',
      );
      expect(loginWithNewPassword.status).toBe(200);

      const ownerUpdate = await http(ctx.app)
        .put(`/api/users/${userId}`)
        .set(auth(userTokens.accessToken))
        .send({ age: 26 });
      expect(ownerUpdate.status).toBe(200);
      expect(ownerUpdate.body.data.age).toBe(26);

      const conflict = await http(ctx.app)
        .put(`/api/users/${targetId}`)
        .set(auth(adminTokens.accessToken))
        .send({ email: 'admin@example.com' });
      expect(conflict.status).toBe(409);

      const missing = await http(ctx.app)
        .put('/api/users/000000000000000000000000')
        .set(auth(adminTokens.accessToken))
        .send({ age: 25 });
      expect(missing.status).toBe(404);
    });

    test('soft delete: запрет, пометка deleted_at, исключение из выборок', async () => {
      const created = await http(ctx.app)
        .post('/api/users')
        .set(auth(adminTokens.accessToken))
        .send({
          name: 'Цель Удаления',
          email: 'target.delete@example.com',
          group_name: 'ББМО-01-23',
          age: 20,
        });
      const targetId = created.body.data._id;

      const forbidden = await http(ctx.app)
        .delete(`/api/users/${targetId}`)
        .set(auth(userTokens.accessToken));
      expect(forbidden.status).toBe(403);

      const statsBefore = await http(ctx.app).get('/api/users/stats');
      const deleted = await http(ctx.app)
        .delete(`/api/users/${targetId}`)
        .set(auth(adminTokens.accessToken));
      expect(deleted.status).toBe(200);
      expect(deleted.body).toEqual({ data: { id: targetId, deleted: true } });

      const document = await ctx.db
        .collection('users')
        .findOne({ _id: new ObjectId(targetId) });
      expect(document.deleted_at).toBeInstanceOf(Date);

      const afterDelete = await http(ctx.app).get(`/api/users/${targetId}`);
      expect(afterDelete.status).toBe(404);
      const statsAfter = await http(ctx.app).get('/api/users/stats');
      expect(statsAfter.body.total).toBe(statsBefore.body.total - 1);

      const deleteAgain = await http(ctx.app)
        .delete(`/api/users/${targetId}`)
        .set(auth(adminTokens.accessToken));
      expect(deleteAgain.status).toBe(404);
    });
  });

  describe('Загрузка аватаров', () => {
    test('загрузка, получение файла, проверки размера/типа/прав', async () => {
      const upload = await http(ctx.app)
        .post(`/api/users/${userId}/avatar`)
        .set(auth(userTokens.accessToken))
        .attach('avatar', Buffer.from('fake-png'), {
          filename: 'avatar.png',
          contentType: 'image/png',
        });
      expect(upload.status).toBe(200);
      expect(upload.body.data.avatar).toBe(`/uploads/avatars/${userId}.png`);
      expect(upload.body.data.password).toBeUndefined();

      const file = await http(ctx.app)
        .get(`/uploads/avatars/${userId}.png`)
        .parse(binaryParser);
      expect(file.status).toBe(200);
      expect(file.headers['content-type']).toBe('image/png');
      expect(Buffer.from(file.body).toString()).toBe('fake-png');

      const webp = await http(ctx.app)
        .post(`/api/users/${userId}/avatar`)
        .set(auth(userTokens.accessToken))
        .attach('avatar', Buffer.from('fake-webp'), {
          filename: 'avatar.webp',
          contentType: 'image/webp',
        });
      expect(webp.status).toBe(200);
      expect(webp.body.data.avatar).toBe(`/uploads/avatars/${userId}.webp`);

      const webpFile = await http(ctx.app)
        .get(`/uploads/avatars/${userId}.webp`)
        .parse(binaryParser);
      expect(webpFile.status).toBe(200);
      expect(webpFile.headers['content-type']).toBe('image/webp');

      const badType = await http(ctx.app)
        .post(`/api/users/${userId}/avatar`)
        .set(auth(userTokens.accessToken))
        .attach('avatar', Buffer.from('text'), {
          filename: 'note.txt',
          contentType: 'text/plain',
        });
      expect(badType.status).toBe(400);
      expect(badType.body.details[0].field).toBe('avatar');

      const noFile = await http(ctx.app)
        .post(`/api/users/${userId}/avatar`)
        .set(auth(userTokens.accessToken));
      expect(noFile.status).toBe(400);
      expect(noFile.body.error).toBe('Файл не передан');

      const tooBig = await http(ctx.app)
        .post(`/api/users/${userId}/avatar`)
        .set(auth(userTokens.accessToken))
        .attach('avatar', Buffer.alloc(256, 1), {
          filename: 'big.png',
          contentType: 'image/png',
        });
      expect(tooBig.status).toBe(400);
      expect(tooBig.body.details[0].message).toContain('слишком большой');

      const forbidden = await http(ctx.app)
        .post(`/api/users/${adminId}/avatar`)
        .set(auth(userTokens.accessToken))
        .attach('avatar', Buffer.from('fake-png'), {
          filename: 'avatar.png',
          contentType: 'image/png',
        });
      expect(forbidden.status).toBe(403);

      const missingAvatar = await http(ctx.app).get(
        '/uploads/avatars/000000000000000000000000.png',
      );
      expect(missingAvatar.status).toBe(404);
      const badAvatarName = await http(ctx.app).get('/uploads/avatars/not-an-avatar.txt');
      expect(badAvatarName.status).toBe(404);
    });
  });

  describe('Админ-маршруты, CORS и защита от NoSQL-инъекций', () => {
    test('GET /api/admin/users только для admin', async () => {
      const noToken = await http(ctx.app).get('/api/admin/users');
      expect(noToken.status).toBe(401);

      const asUser = await http(ctx.app)
        .get('/api/admin/users')
        .set(auth(userTokens.accessToken));
      expect(asUser.status).toBe(403);

      const asAdmin = await http(ctx.app)
        .get('/api/admin/users?limit=2')
        .set(auth(adminTokens.accessToken));
      expect(asAdmin.status).toBe(200);
      expect(asAdmin.body.data).toHaveLength(2);
      expect(asAdmin.body.pagination.limit).toBe(2);
    });

    test('CORS whitelist и preflight', async () => {
      const allowed = await http(ctx.app)
        .get('/api/users?limit=1')
        .set('Origin', 'http://localhost:5173');
      expect(allowed.status).toBe(200);
      expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(allowed.headers['access-control-allow-credentials']).toBe('true');

      const denied = await http(ctx.app)
        .get('/api/users?limit=1')
        .set('Origin', 'http://evil.example');
      expect(denied.status).toBe(403);
      expect(denied.body.error).toBe('CORS origin not allowed');

      const preflight = await http(ctx.app)
        .options('/api/users')
        .set('Origin', 'http://localhost:3000')
        .set('Access-Control-Request-Method', 'PUT');
      expect(preflight.status).toBe(204);
      expect(preflight.headers['access-control-allow-methods']).toContain('PUT');
    });

    test('NoSQL-инъекция в теле запроса отклоняется', async () => {
      const response = await http(ctx.app)
        .post('/api/auth/login')
        .send({ email: { $ne: null }, password: 'secret123' });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Validation failed');
      expect(response.body.details[0].field).toBe('email.$ne');
    });
  });
});
