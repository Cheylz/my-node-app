const bcrypt = require('bcryptjs');
const User = require('../models/user');
const { HttpError } = require('../errors');

class AuthService {
  constructor({ logger, tokenService, config, mailer = null }) {
    this.logger = logger;
    this.tokenService = tokenService;
    this.config = config;
    this.mailer = mailer;
  }

  async register(payload) {
    this.logger.auth(`Регистрация: ${payload.email}`);
    const existing = await User.findByEmail(payload.email);
    if (existing) {
      this.logger.auth(`Регистрация отклонена, email занят: ${payload.email}`);
      throw new HttpError(409, 'Email already exists');
    }

    const password = await bcrypt.hash(payload.password, this.config.bcryptRounds);
    const user = await User.create({ ...payload, password, role: 'user' });
    const tokens = this.tokenService.issueTokens(user);
    this.logger.auth(`Зарегистрирован пользователь: ${user.email} (role=user)`);
    if (this.mailer) {
      try {
        await this.mailer.sendWelcome(user);
      } catch (error) {
        this.logger.error(`Ошибка email-уведомления: ${error.message}`);
      }
    }

    return {
      data: {
        userId: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
      },
      ...tokens,
    };
  }

  async login(payload) {
    this.logger.auth(`Попытка входа: ${payload.email}`);
    const user = await User.findByEmail(payload.email);
    const valid =
      user && user.password
        ? await bcrypt.compare(payload.password, user.password)
        : false;

    if (!valid) {
      this.logger.auth(`Неудачная попытка входа: ${payload.email}`);
      throw new HttpError(401, 'Invalid credentials');
    }

    const tokens = this.tokenService.issueTokens(user);
    this.logger.auth(`Успешный вход: ${user.email} (role=${user.role || 'user'})`);
    return tokens;
  }

  async refresh(payload) {
    const tokenPayload = this.tokenService.verifyRefresh(payload.refreshToken);
    const user = await User.findById(tokenPayload.userId);
    if (!user) {
      throw new HttpError(401, 'Unauthorized');
    }
    this.tokenService.revoke(tokenPayload.jti);
    const tokens = this.tokenService.issueTokens(user);
    this.logger.auth(`Токены обновлены: ${user.email}`);
    return tokens;
  }

  async logout(payload) {
    const revoked = this.tokenService.revokeByToken(payload.refreshToken);
    if (revoked) {
      this.logger.auth(`Выход: ${revoked.email}`);
    }
    return { data: { loggedOut: true } };
  }
}

module.exports = AuthService;
