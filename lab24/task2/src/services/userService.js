const bcrypt = require('bcryptjs');
const config = require('../config');
const User = require('../models/user');
const { HttpError } = require('../errors');

class UserService {
  constructor({ logger }) {
    this.logger = logger;
  }

  sanitize(user) {
    if (!user) {
      return user;
    }
    const { password, ...rest } = user;
    void password;
    return rest;
  }

  async list() {
    const users = await User.findAll();
    return users.map((user) => this.sanitize(user));
  }

  async getById(id) {
    const user = await User.findById(id);
    if (!user) {
      throw new HttpError(404, 'User not found');
    }
    return this.sanitize(user);
  }

  async create(payload) {
    this.logger.service(`Создание пользователя: ${payload.email}`);
    this.logger.service('Проверка уникальности email');
    const existing = await User.findByEmail(payload.email);
    if (existing) {
      this.logger.service('Email уже существует');
      throw new HttpError(409, 'Email already exists');
    }

    const data = { ...payload };
    if (data.password) {
      data.password = await bcrypt.hash(data.password, config.bcryptRounds);
    }

    const user = await User.create(data);
    this.logger.service(`Email отправлен: ${user.email}`);
    return this.sanitize(user);
  }

  async update(id, payload) {
    const current = await User.findById(id);
    if (!current) {
      throw new HttpError(404, 'User not found');
    }

    if (payload.email && payload.email !== current.email) {
      this.logger.service('Проверка уникальности email');
      const existing = await User.findByEmail(payload.email, id);
      if (existing) {
        this.logger.service('Email уже существует');
        throw new HttpError(409, 'Email already exists');
      }
    }

    const data = { ...payload };
    if (data.password) {
      data.password = await bcrypt.hash(data.password, config.bcryptRounds);
    }

    const updated = await User.update(id, data);
    if (!updated) {
      throw new HttpError(404, 'User not found');
    }
    this.logger.service(`Пользователь обновлен: ${updated.email}`);
    return this.sanitize(updated);
  }

  async remove(id) {
    const deleted = await User.delete(id);
    if (!deleted) {
      throw new HttpError(404, 'User not found');
    }
    this.logger.service(`Пользователь удален: ${id}`);
    return { id, deleted: true };
  }
}

module.exports = UserService;
