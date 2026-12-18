const bcrypt = require('bcryptjs');
const config = require('../config');
const User = require('../models/user');
const { HttpError } = require('../errors');

function escapeCsv(value) {
  if (value === null || value === undefined) {
    return '';
  }
  const text = String(value);
  if (/[",\r\n;]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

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

  async list(options = {}) {
    if (
      options.age_min !== undefined &&
      options.age_max !== undefined &&
      options.age_min > options.age_max
    ) {
      throw new HttpError(400, 'Validation failed', [
        { field: 'age_min', message: 'не может быть больше age_max' },
      ]);
    }
    const result = await User.findAll(options);
    return {
      data: result.data.map((user) => this.sanitize(user)),
      pagination: result.pagination,
    };
  }

  async search(options) {
    const result = await User.search(options.q, options.limit);
    return {
      found: result.found,
      data: result.data.map((user) => this.sanitize(user)),
    };
  }

  async getStats() {
    return User.getStats();
  }

  async exportCsv(options = {}) {
    const users = await User.findForExport(options);
    const columns = ['_id', 'name', 'email', 'group_name', 'age', 'course', 'created_at'];
    const rows = users.map((user) =>
      columns
        .map((column) => {
          if (column === '_id') {
            return escapeCsv(user._id.toString());
          }
          if (column === 'created_at') {
            return escapeCsv(
              user.created_at instanceof Date
                ? user.created_at.toISOString()
                : user.created_at,
            );
          }
          return escapeCsv(user[column]);
        })
        .join(','),
    );
    return `\uFEFF${[columns.join(','), ...rows].join('\r\n')}`;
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

  async findByEmail(email) {
    return User.findByEmail(email);
  }
}

module.exports = UserService;
