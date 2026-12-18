jest.mock('../../src/models/user', () => ({
  findByEmail: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
}));

const jwt = require('jsonwebtoken');
const User = require('../../src/models/user');
const TokenService = require('../../src/services/tokenService');
const AuthService = require('../../src/services/authService');

const config = {
  jwtSecret: 'unit-access-secret',
  jwtRefreshSecret: 'unit-refresh-secret',
  accessTokenTtl: 900,
  refreshTokenTtl: 3600,
  bcryptRounds: 4,
};

function createLogger() {
  return {
    info: jest.fn(),
    error: jest.fn(),
    service: jest.fn(),
    model: jest.fn(),
    auth: jest.fn(),
  };
}

function createAuth(overrides = {}) {
  const logger = createLogger();
  const tokenService = new TokenService({ config: { ...config, ...overrides.tokenConfig }, logger });
  const mailer =
    overrides.mailer === undefined
      ? { sendWelcome: jest.fn().mockResolvedValue({}) }
      : overrides.mailer;
  const service = new AuthService({
    logger,
    tokenService,
    config: { ...config, ...overrides.authConfig },
    mailer,
  });
  return { service, tokenService, logger, mailer };
}

const user = {
  _id: { toString: () => '507f1f77bcf86cd799439011' },
  name: 'Иван',
  email: 'ivan@example.com',
  role: 'user',
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('TokenService', () => {
  test('выпускает и проверяет access/refresh токены', () => {
    const { tokenService } = createAuth();
    const tokens = tokenService.issueTokens(user);
    expect(tokens.expiresIn).toBe(900);
    const access = tokenService.verifyAccess(tokens.accessToken);
    expect(access.userId).toBe('507f1f77bcf86cd799439011');
    expect(access.email).toBe('ivan@example.com');
    expect(access.role).toBe('user');

    const refresh = tokenService.verifyRefresh(tokens.refreshToken);
    expect(refresh.type).toBe('refresh');
    expect(tokenService.refreshTokens.has(refresh.jti)).toBe(true);
  });

  test('просроченный access-токен дает 401 Token expired', () => {
    const { tokenService, logger } = createAuth();
    const expired = jwt.sign(
      { userId: '1', email: 'a@b.c', role: 'user' },
      config.jwtSecret,
      { algorithm: 'HS256', expiresIn: -10 },
    );
    let error;
    try {
      tokenService.verifyAccess(expired);
    } catch (caught) {
      error = caught;
    }
    expect(error.status).toBe(401);
    expect(error.message).toBe('Token expired');
    void logger;
  });

  test('битый access-токен дает 401 Unauthorized', () => {
    const { tokenService } = createAuth();
    expect(() => tokenService.verifyAccess('not-a-token')).toThrow('Unauthorized');
  });

  test('просроченный и чужой refresh-токен отклоняются', () => {
    const { tokenService } = createAuth();
    const expired = jwt.sign(
      { userId: '1', type: 'refresh' },
      config.jwtRefreshSecret,
      { algorithm: 'HS256', expiresIn: -10, jwtid: 'jti-expired' },
    );
    expect(() => tokenService.verifyRefresh(expired)).toThrow('Refresh token expired');

    const wrongSecret = jwt.sign(
      { userId: '1', type: 'refresh' },
      'other-secret',
      { algorithm: 'HS256', expiresIn: 100, jwtid: 'jti-wrong' },
    );
    expect(() => tokenService.verifyRefresh(wrongSecret)).toThrow('Unauthorized');

    const validButNotStored = jwt.sign(
      { userId: '1', type: 'refresh' },
      config.jwtRefreshSecret,
      { algorithm: 'HS256', expiresIn: 100, jwtid: 'jti-unknown' },
    );
    expect(() => tokenService.verifyRefresh(validButNotStored)).toThrow('Unauthorized');
  });

  test('revokeByToken возвращает null для невалидного токена и отзывает валидный', () => {
    const { tokenService } = createAuth();
    expect(tokenService.revokeByToken('garbage')).toBeNull();
    const refreshToken = tokenService.signRefresh(user, 'jti-manual');
    expect(tokenService.refreshTokens.has('jti-manual')).toBe(true);
    const payload = tokenService.revokeByToken(refreshToken);
    expect(payload.jti).toBe('jti-manual');
    expect(tokenService.refreshTokens.has('jti-manual')).toBe(false);
  });

  test('payloadOf подставляет роль user по умолчанию', () => {
    const { tokenService } = createAuth();
    const payload = tokenService.payloadOf({
      _id: { toString: () => 'id1' },
      email: 'x@y.z',
    });
    expect(payload.role).toBe('user');
  });

  test('purgeExpired удаляет истекшие refresh-токены', () => {
    let now = 100000;
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    const { tokenService } = createAuth();
    const expired = tokenService.signRefresh(user, 'jti-old');
    const fresh = tokenService.signRefresh(user, 'jti-new');
    expect(expired).toBeTruthy();
    now += config.refreshTokenTtl * 1000 + 1;
    tokenService.purgeExpired();
    expect(tokenService.refreshTokens.has('jti-old')).toBe(false);
    expect(tokenService.refreshTokens.has('jti-new')).toBe(false);
    now -= config.refreshTokenTtl * 1000 + 1;
    tokenService.refreshTokens.set('jti-keep', {
      userId: '1',
      expiresAt: now + 5000,
    });
    tokenService.refreshTokens.set('jti-drop', {
      userId: '1',
      expiresAt: now - 1,
    });
    tokenService.purgeExpired();
    expect(tokenService.refreshTokens.has('jti-keep')).toBe(true);
    expect(tokenService.refreshTokens.has('jti-drop')).toBe(false);
    expect(fresh).toBeTruthy();
    spy.mockRestore();
  });
});

describe('AuthService.register', () => {
  test('отклоняет занятый email', async () => {
    User.findByEmail.mockResolvedValue(user);
    const { service, mailer } = createAuth();
    await expect(
      service.register({ name: 'Иван', email: 'ivan@example.com', password: 'secret1' }),
    ).rejects.toMatchObject({ status: 409 });
    expect(mailer.sendWelcome).not.toHaveBeenCalled();
  });

  test('регистрирует, хеширует пароль, шлет письмо и возвращает токены', async () => {
    User.findByEmail.mockResolvedValue(null);
    User.create.mockImplementation(async (data) => ({ _id: user._id, ...data }));
    const { service, mailer } = createAuth();
    const result = await service.register({
      name: 'Иван',
      email: 'ivan@example.com',
      password: 'secret1',
    });
    expect(result.data).toMatchObject({
      userId: '507f1f77bcf86cd799439011',
      email: 'ivan@example.com',
      role: 'user',
    });
    expect(typeof result.accessToken).toBe('string');
    expect(typeof result.refreshToken).toBe('string');
    const created = User.create.mock.calls[0][0];
    expect(created.password).toMatch(/^\$2[aby]\$/);
    expect(created.role).toBe('user');
    expect(mailer.sendWelcome).toHaveBeenCalledTimes(1);
  });

  test('ошибка отправки письма не ломает регистрацию', async () => {
    User.findByEmail.mockResolvedValue(null);
    User.create.mockResolvedValue({ ...user });
    const mailer = { sendWelcome: jest.fn().mockRejectedValue(new Error('smtp')) };
    const { service, logger } = createAuth({ mailer });
    const result = await service.register({
      name: 'Иван',
      email: 'ivan@example.com',
      password: 'secret1',
    });
    expect(result.accessToken).toBeTruthy();
    expect(logger.error).toHaveBeenCalled();
  });
});

describe('AuthService.login', () => {
  test('неизвестный пользователь дает 401', async () => {
    User.findByEmail.mockResolvedValue(null);
    const { service } = createAuth();
    await expect(
      service.login({ email: 'nobody@example.com', password: 'x' }),
    ).rejects.toMatchObject({ status: 401 });
  });

  test('пользователь без пароля дает 401', async () => {
    User.findByEmail.mockResolvedValue({ ...user });
    const { service } = createAuth();
    await expect(
      service.login({ email: 'ivan@example.com', password: 'x' }),
    ).rejects.toMatchObject({ status: 401 });
  });

  test('неверный пароль дает 401', async () => {
    const { service } = createAuth();
    User.findByEmail.mockResolvedValue(null);
    const first = await service.register({
      name: 'Иван',
      email: 'ivan@example.com',
      password: 'correct1',
    });
    expect(first.accessToken).toBeTruthy();
    const created = User.create.mock.calls[0][0];
    User.findByEmail.mockResolvedValue({
      _id: user._id,
      name: 'Иван',
      email: 'ivan@example.com',
      role: 'user',
      password: created.password,
    });
    await expect(
      service.login({ email: 'ivan@example.com', password: 'wrong1' }),
    ).rejects.toMatchObject({ status: 401 });
  });

  test('верный пароль возвращает токены', async () => {
    const { service } = createAuth();
    User.findByEmail.mockResolvedValue(null);
    await service.register({
      name: 'Иван',
      email: 'ivan@example.com',
      password: 'correct1',
    });
    const stored = {
      _id: user._id,
      name: 'Иван',
      email: 'ivan@example.com',
      role: 'user',
      password: User.create.mock.calls[0][0].password,
    };
    User.findByEmail.mockResolvedValue(stored);
    const tokens = await service.login({ email: 'ivan@example.com', password: 'correct1' });
    expect(tokens.expiresIn).toBe(900);
    expect(tokens.accessToken.split('.')).toHaveLength(3);
  });
});

describe('AuthService refresh и logout', () => {
  test('refresh ротирует токен и отзывает старый', async () => {
    const { service, tokenService } = createAuth();
    const tokens = tokenService.issueTokens(user);
    User.findById.mockResolvedValue({ ...user });
    const refreshed = await service.refresh({ refreshToken: tokens.refreshToken });
    expect(refreshed.refreshToken).not.toBe(tokens.refreshToken);
    expect(() => tokenService.verifyRefresh(tokens.refreshToken)).toThrow('Unauthorized');
    expect(tokenService.verifyRefresh(refreshed.refreshToken).userId).toBe(
      '507f1f77bcf86cd799439011',
    );
  });

  test('refresh для удаленного пользователя дает 401', async () => {
    const { service, tokenService } = createAuth();
    const tokens = tokenService.issueTokens(user);
    User.findById.mockResolvedValue(null);
    await expect(service.refresh({ refreshToken: tokens.refreshToken })).rejects.toMatchObject({
      status: 401,
    });
  });

  test('logout отзывает refresh-токен', async () => {
    const { service, tokenService } = createAuth();
    const tokens = tokenService.issueTokens(user);
    const result = await service.logout({ refreshToken: tokens.refreshToken });
    expect(result).toEqual({ data: { loggedOut: true } });
    expect(() => tokenService.verifyRefresh(tokens.refreshToken)).toThrow('Unauthorized');
  });

  test('logout с невалидным токеном идемпотентен', async () => {
    const { service, logger } = createAuth();
    const result = await service.logout({ refreshToken: 'broken-token' });
    expect(result).toEqual({ data: { loggedOut: true } });
    expect(logger.auth).not.toHaveBeenCalled();
  });
});
