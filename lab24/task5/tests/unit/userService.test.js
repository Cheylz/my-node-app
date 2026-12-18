const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

jest.mock('../../src/models/user', () => ({
  findAll: jest.fn(),
  search: jest.fn(),
  getStats: jest.fn(),
  findById: jest.fn(),
  findByEmail: jest.fn(),
  findExistingEmails: jest.fn(),
  findForExport: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  bulkCreate: jest.fn(),
  setAvatar: jest.fn(),
  validate: jest.fn((data) => ({ ...data })),
}));

const User = require('../../src/models/user');
const UserService = require('../../src/services/userService');
const { TtlCache } = require('../../src/lib/cache');

function createLogger() {
  return {
    info: jest.fn(),
    error: jest.fn(),
    service: jest.fn(),
    model: jest.fn(),
    auth: jest.fn(),
  };
}

function createService(overrides = {}) {
  const uploadsDir = overrides.uploadsDir || fs.mkdtempSync(path.join(os.tmpdir(), 'lab24-u-'));
  const cache = overrides.cache === undefined ? new TtlCache({ ttlMs: 60000 }) : overrides.cache;
  const mailer = overrides.mailer || {
    sendWelcome: jest.fn().mockResolvedValue({}),
    sendProfileUpdated: jest.fn().mockResolvedValue({}),
  };
  const logger = overrides.logger || createLogger();
  const service = new UserService({
    logger,
    config: {
      bcryptRounds: 4,
      uploadsDir,
      avatarMaxBytes: 1024,
    },
    cache,
    mailer,
  });
  return { service, cache, mailer, logger, uploadsDir };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('UserService.list', () => {
  test('кеширует результат и скрывает password', async () => {
    User.findAll.mockResolvedValue({
      data: [{ _id: '1', name: 'Иван', password: 'hash' }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });
    const { service, cache } = createService();

    const first = await service.list({ page: 1, limit: 10 });
    const second = await service.list({ page: 1, limit: 10 });

    expect(User.findAll).toHaveBeenCalledTimes(1);
    expect(first.data[0].password).toBeUndefined();
    expect(second).toEqual(first);
    expect(cache.stats.hits).toBe(1);
  });

  test('отклоняет age_min больше age_max', async () => {
    const { service } = createService();
    await expect(service.list({ age_min: 30, age_max: 20 })).rejects.toMatchObject({
      status: 400,
      details: [{ field: 'age_min' }],
    });
  });

  test('работает без кеша', async () => {
    User.findAll.mockResolvedValue({
      data: [{ _id: '1', name: 'Иван', password: 'hash' }],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });
    const { service } = createService({ cache: null });
    const result = await service.list();
    expect(result.data).toHaveLength(1);
    expect(result.data[0].password).toBeUndefined();
  });
});

describe('UserService поиск, статистика, получение', () => {
  test('search кеширует и санитизирует', async () => {
    User.search.mockResolvedValue({
      found: 1,
      data: [{ _id: '1', name: 'Иван', score: 1.5, password: 'hash' }],
    });
    const { service } = createService();
    const first = await service.search({ q: 'Иван', limit: 5 });
    const second = await service.search({ q: 'Иван', limit: 5 });
    expect(User.search).toHaveBeenCalledTimes(1);
    expect(first.found).toBe(1);
    expect(first.data[0].score).toBe(1.5);
    expect(first.data[0].password).toBeUndefined();
    expect(second).toEqual(first);
  });

  test('getStats кешируется', async () => {
    User.getStats.mockResolvedValue({ total: 5, averageAge: 20 });
    const { service } = createService();
    await service.getStats();
    const stats = await service.getStats();
    expect(stats.total).toBe(5);
    expect(User.getStats).toHaveBeenCalledTimes(1);
  });

  test('getById возвращает пользователя без пароля', async () => {
    User.findById.mockResolvedValue({ _id: '1', email: 'a@b.c', password: 'hash' });
    const { service } = createService();
    const user = await service.getById('1');
    expect(user.email).toBe('a@b.c');
    expect(user.password).toBeUndefined();
    expect(service.sanitize(null)).toBeNull();
  });

  test('getById бросает 404', async () => {
    User.findById.mockResolvedValue(null);
    const { service } = createService();
    await expect(service.getById('1')).rejects.toMatchObject({ status: 404 });
  });
});

describe('UserService создание и обновление', () => {
  test('create проверяет дубликат email', async () => {
    User.findByEmail.mockResolvedValue({ _id: '1', email: 'dup@example.com' });
    const { service, mailer } = createService();
    await expect(
      service.create({ email: 'dup@example.com', name: 'Дубль' }),
    ).rejects.toMatchObject({ status: 409 });
    expect(mailer.sendWelcome).not.toHaveBeenCalled();
  });

  test('create хеширует пароль, шлет email и сбрасывает кеш', async () => {
    User.findByEmail.mockResolvedValue(null);
    User.create.mockImplementation(async (data) => ({
      _id: '1',
      ...data,
    }));
    const { service, cache, mailer } = createService();
    cache.set('users:list:{}', { stale: true });
    const user = await service.create({
      name: 'Петр',
      email: 'petr@example.com',
      password: 'secret123',
    });
    expect(user.password).toBeUndefined();
    const storedPassword = User.create.mock.calls[0][0].password;
    expect(storedPassword).not.toBe('secret123');
    expect(storedPassword).toMatch(/^\$2[aby]\$/);
    expect(mailer.sendWelcome).toHaveBeenCalledTimes(1);
    expect(cache.get('users:list:{}')).toBeUndefined();
  });

  test('create не падает при ошибке почты', async () => {
    User.findByEmail.mockResolvedValue(null);
    User.create.mockResolvedValue({ _id: '1', name: 'Петр', email: 'petr@example.com' });
    const mailer = {
      sendWelcome: jest.fn().mockRejectedValue(new Error('smtp down')),
    };
    const { service, logger } = createService({ mailer });
    const user = await service.create({ name: 'Петр', email: 'petr@example.com' });
    expect(user.email).toBe('petr@example.com');
    expect(logger.error).toHaveBeenCalled();
  });

  test('create работает без mailer', async () => {
    User.findByEmail.mockResolvedValue(null);
    User.create.mockResolvedValue({ _id: '1', email: 'x@y.z' });
    const { service } = createService({ mailer: null });
    const user = await service.create({ email: 'x@y.z' });
    expect(user.email).toBe('x@y.z');
  });

  test('update бросает 404 для несуществующего', async () => {
    User.findById.mockResolvedValue(null);
    const { service } = createService();
    await expect(service.update('1', { age: 20 })).rejects.toMatchObject({ status: 404 });
  });

  test('update проверяет занятость нового email', async () => {
    User.findById.mockResolvedValue({ _id: '1', email: 'old@example.com' });
    User.findByEmail.mockResolvedValue({ _id: '2', email: 'new@example.com' });
    const { service } = createService();
    await expect(service.update('1', { email: 'new@example.com' })).rejects.toMatchObject({
      status: 409,
    });
  });

  test('update хеширует пароль и уведомляет', async () => {
    User.findById.mockResolvedValue({ _id: '1', email: 'old@example.com' });
    User.update.mockImplementation(async (_id, data) => ({
      _id: '1',
      email: 'old@example.com',
      ...data,
    }));
    const { service, mailer } = createService();
    const updated = await service.update('1', { password: 'newpass1' });
    expect(updated.password).toBeUndefined();
    expect(User.update.mock.calls[0][1].password).toMatch(/^\$2[aby]\$/);
    expect(mailer.sendProfileUpdated).toHaveBeenCalledTimes(1);
  });

  test('update бросает 404 если запись исчезла', async () => {
    User.findById.mockResolvedValue({ _id: '1', email: 'old@example.com' });
    User.update.mockResolvedValue(null);
    const { service } = createService();
    await expect(service.update('1', { age: 21 })).rejects.toMatchObject({ status: 404 });
  });
});

describe('UserService удаление и импорт', () => {
  test('remove бросает 404 если не найдено', async () => {
    User.delete.mockResolvedValue(0);
    const { service } = createService();
    await expect(service.remove('1')).rejects.toMatchObject({ status: 404 });
  });

  test('remove делает soft delete и сбрасывает кеш', async () => {
    User.delete.mockResolvedValue(1);
    const { service, cache } = createService();
    cache.set('users:item:1', { _id: '1' });
    const result = await service.remove('1');
    expect(result).toEqual({ id: '1', deleted: true });
    expect(cache.size).toBe(0);
  });

  test('importUsers отклоняет дубликаты внутри файла', async () => {
    const { service } = createService();
    await expect(
      service.importUsers([
        { name: 'A', email: 'a@example.com' },
        { name: 'B', email: 'a@example.com' },
      ]),
    ).rejects.toMatchObject({ status: 409 });
  });

  test('importUsers отклоняет уже существующие email', async () => {
    User.findExistingEmails.mockResolvedValue(['old@example.com']);
    const { service } = createService();
    await expect(
      service.importUsers([{ name: 'A', email: 'old@example.com' }]),
    ).rejects.toMatchObject({
      status: 409,
      details: [{ message: 'уже существует: old@example.com' }],
    });
  });

  test('importUsers хеширует пароли и возвращает статистику', async () => {
    User.findExistingEmails.mockResolvedValue([]);
    User.bulkCreate.mockResolvedValue({ insertedCount: 2 });
    const { service, cache } = createService();
    cache.set('users:stats', { total: 0 });
    const result = await service.importUsers([
      { name: 'A', email: 'a@example.com', password: 'secret1' },
      { name: 'B', email: 'b@example.com' },
    ]);
    expect(result).toEqual({ imported: 2, total: 2 });
    const documents = User.bulkCreate.mock.calls[0][0];
    expect(documents[0].password).toMatch(/^\$2[aby]\$/);
    expect(documents[1].password).toBeUndefined();
    expect(cache.size).toBe(0);
  });
});

describe('UserService экспорт', () => {
  test('exportData формирует CSV с экранированием и BOM', async () => {
    User.findForExport.mockResolvedValue([
      {
        _id: { toString: () => '507f1f77bcf86cd799439011' },
        name: 'Иванов, "Иван"',
        email: 'ivan@example.com',
        group_name: 'ББМО-01-23',
        age: 20,
        course: null,
        role: 'user',
        password: 'hash',
        created_at: new Date('2025-01-01T00:00:00.000Z'),
        updated_at: new Date('2025-01-02T00:00:00.000Z'),
      },
    ]);
    const { service } = createService();
    const csv = await service.exportData({}, 'csv');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('_id,name,email,group_name,age,course,role,created_at,updated_at');
    expect(csv).toContain('"Иванов, ""Иван"""');
    expect(csv).toContain('2025-01-01T00:00:00.000Z');
    expect(csv).not.toContain('hash');
  });

  test('exportData экранирует CSV-формулы', async () => {
    User.findForExport.mockResolvedValue([
      {
        _id: { toString: () => '507f1f77bcf86cd799439011' },
        name: '=HYPERLINK("http://evil.example")',
        email: 'formula@example.com',
        group_name: 'ББМО-01-23',
        age: 20,
        course: 1,
        role: 'user',
        created_at: new Date('2025-01-01T00:00:00.000Z'),
        updated_at: new Date('2025-01-01T00:00:00.000Z'),
      },
    ]);
    const { service } = createService();
    const csv = await service.exportData({}, 'csv');
    expect(csv).toContain('"\'=HYPERLINK(""http://evil.example"")"');
  });

  test('exportData поддерживает JSON и строковые даты', async () => {
    User.findForExport.mockResolvedValue([
      {
        _id: { toString: () => '507f1f77bcf86cd799439011' },
        name: 'Иван',
        email: 'ivan@example.com',
        created_at: '2025-01-01T00:00:00.000Z',
        updated_at: '2025-01-01T00:00:00.000Z',
        password: 'hash',
      },
    ]);
    const { service } = createService();
    const json = await service.exportData({}, 'json');
    expect(json.total).toBe(1);
    expect(json.data[0].password).toBeUndefined();
    const csv = await service.exportData({}, 'csv');
    expect(csv).toContain('2025-01-01T00:00:00.000Z');
  });
});

describe('UserService аватар', () => {
  test('валидирует файл', async () => {
    const { service } = createService();
    await expect(service.updateAvatar('1', null)).rejects.toMatchObject({ status: 400 });
    await expect(
      service.updateAvatar('1', { buffer: Buffer.from('x'), mimetype: 'text/plain', size: 1 }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.updateAvatar('1', { buffer: Buffer.alloc(2048), mimetype: 'image/png', size: 2048 }),
    ).rejects.toMatchObject({ status: 400 });
  });

  test('бросает 404 если пользователь не найден', async () => {
    User.findById.mockResolvedValue(null);
    const { service } = createService();
    await expect(
      service.updateAvatar('507f1f77bcf86cd799439011', {
        buffer: Buffer.from('png'),
        mimetype: 'image/png',
        size: 3,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('сохраняет файл и обновляет пользователя', async () => {
    User.findById.mockResolvedValue({ _id: { toString: () => '507f1f77bcf86cd799439011' } });
    User.setAvatar.mockResolvedValue({
      _id: '507f1f77bcf86cd799439011',
      email: 'a@example.com',
      avatar: '/uploads/avatars/507f1f77bcf86cd799439011.png',
      password: 'hash',
    });
    const { service, uploadsDir } = createService();
    const updated = await service.updateAvatar('507f1f77bcf86cd799439011', {
      buffer: Buffer.from('png-bytes'),
      mimetype: 'image/png',
      size: 9,
    });
    expect(updated.avatar).toBe('/uploads/avatars/507f1f77bcf86cd799439011.png');
    expect(updated.password).toBeUndefined();
    const saved = fs.readFileSync(path.join(uploadsDir, 'avatars', '507f1f77bcf86cd799439011.png'));
    expect(saved.toString()).toBe('png-bytes');
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  });

  test('бросает 404 если пользователь удален при установке аватара', async () => {
    User.findById.mockResolvedValue({ _id: { toString: () => '507f1f77bcf86cd799439011' } });
    User.setAvatar.mockResolvedValue(null);
    const { service, uploadsDir } = createService();
    await expect(
      service.updateAvatar('507f1f77bcf86cd799439011', {
        buffer: Buffer.from('png'),
        mimetype: 'image/jpeg',
        size: 3,
      }),
    ).rejects.toMatchObject({ status: 404 });
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  });
});

describe('UserService.findByEmail', () => {
  test('делегирует модельному слою', async () => {
    User.findByEmail.mockResolvedValue({ _id: '1' });
    const { service } = createService();
    const found = await service.findByEmail('a@example.com');
    expect(found._id).toBe('1');
  });
});
