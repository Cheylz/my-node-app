const fs = require('node:fs/promises');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const defaultConfig = require('../config');
const User = require('../models/user');
const { HttpError } = require('../errors');

const CACHE_PREFIX = 'users:';

const IMAGE_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

function escapeCsv(value) {
  if (value === null || value === undefined) {
    return '';
  }
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n;]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

class UserService {
  constructor({ logger, config = defaultConfig, cache = null, mailer = null }) {
    this.logger = logger;
    this.config = config;
    this.cache = cache;
    this.mailer = mailer;
  }

  sanitize(user) {
    if (!user) {
      return user;
    }
    const { password, ...rest } = user;
    void password;
    return rest;
  }

  async remember(key, loader) {
    if (!this.cache) {
      return loader();
    }
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const value = await loader();
    this.cache.set(key, value);
    return value;
  }

  invalidateCache() {
    if (this.cache) {
      this.cache.invalidatePrefix(CACHE_PREFIX);
    }
  }

  async safeNotify(action) {
    if (!this.mailer) {
      return null;
    }
    try {
      return await action();
    } catch (error) {
      this.logger.error(`Ошибка email-уведомления: ${error.message}`);
      return null;
    }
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
    const key = `${CACHE_PREFIX}list:${JSON.stringify(options)}`;
    return this.remember(key, async () => {
      const result = await User.findAll(options);
      return {
        data: result.data.map((user) => this.sanitize(user)),
        pagination: result.pagination,
      };
    });
  }

  async search(options) {
    const key = `${CACHE_PREFIX}search:${JSON.stringify(options)}`;
    return this.remember(key, async () => {
      const result = await User.search(options.q, options.limit);
      return {
        found: result.found,
        data: result.data.map((user) => this.sanitize(user)),
      };
    });
  }

  async getStats() {
    return this.remember(`${CACHE_PREFIX}stats`, () => User.getStats());
  }

  async getById(id) {
    const key = `${CACHE_PREFIX}item:${id}`;
    return this.remember(key, async () => {
      const user = await User.findById(id);
      if (!user) {
        throw new HttpError(404, 'User not found');
      }
      return this.sanitize(user);
    });
  }

  async exportData(options = {}, format = 'csv') {
    const users = await User.findForExport(options);
    const sanitized = users.map((user) => this.sanitize(user));

    if (format === 'json') {
      return {
        total: sanitized.length,
        data: sanitized,
      };
    }

    const columns = [
      '_id',
      'name',
      'email',
      'group_name',
      'age',
      'course',
      'role',
      'created_at',
      'updated_at',
    ];
    const rows = sanitized.map((user) =>
      columns
        .map((column) => {
          if (column === '_id') {
            return escapeCsv(user._id.toString());
          }
          if (column === 'created_at' || column === 'updated_at') {
            const value = user[column];
            return escapeCsv(value instanceof Date ? value.toISOString() : value);
          }
          return escapeCsv(user[column]);
        })
        .join(','),
    );
    return `\uFEFF${[columns.join(','), ...rows].join('\r\n')}`;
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
      data.password = await bcrypt.hash(data.password, this.config.bcryptRounds);
    }

    const user = await User.create(data);
    this.invalidateCache();
    const sanitized = this.sanitize(user);
    await this.safeNotify(() => this.mailer.sendWelcome(sanitized));
    return sanitized;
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
      data.password = await bcrypt.hash(data.password, this.config.bcryptRounds);
    }

    const updated = await User.update(id, data);
    if (!updated) {
      throw new HttpError(404, 'User not found');
    }
    this.invalidateCache();
    const sanitized = this.sanitize(updated);
    await this.safeNotify(() => this.mailer.sendProfileUpdated(sanitized));
    this.logger.service(`Пользователь обновлен: ${updated.email}`);
    return sanitized;
  }

  async remove(id) {
    const deleted = await User.delete(id);
    if (!deleted) {
      throw new HttpError(404, 'User not found');
    }
    this.invalidateCache();
    this.logger.service(`Пользователь помечен удаленным (soft delete): ${id}`);
    return { id, deleted: true };
  }

  async importUsers(items) {
    const emails = items.map((item) => item.email);
    const seen = new Set();
    let duplicateIndex = -1;
    for (let index = 0; index < emails.length; index += 1) {
      if (seen.has(emails[index])) {
        duplicateIndex = index;
        break;
      }
      seen.add(emails[index]);
    }
    if (duplicateIndex !== -1) {
      throw new HttpError(409, 'Email already exists', [
        {
          field: `users.${duplicateIndex}.email`,
          message: `дубликат в файле импорта: ${emails[duplicateIndex]}`,
        },
      ]);
    }

    const existing = await User.findExistingEmails(emails);
    if (existing.length > 0) {
      throw new HttpError(
        409,
        'Email already exists',
        existing.map((email) => ({ field: 'email', message: `уже существует: ${email}` })),
      );
    }

    const documents = [];
    for (const item of items) {
      const data = User.validate(item);
      if (data.password) {
        data.password = await bcrypt.hash(data.password, this.config.bcryptRounds);
      }
      documents.push(data);
    }

    const result = await User.bulkCreate(documents);
    this.invalidateCache();
    this.logger.service(`Импортировано пользователей: ${result.insertedCount}`);
    return { imported: result.insertedCount, total: items.length };
  }

  async updateAvatar(id, file) {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new HttpError(400, 'Файл не передан', [
        { field: 'avatar', message: 'выберите файл изображения' },
      ]);
    }
    const extension = IMAGE_TYPES[file.mimetype];
    if (!extension) {
      throw new HttpError(400, 'Validation failed', [
        { field: 'avatar', message: 'допустимы только PNG, JPEG или WebP' },
      ]);
    }
    if (file.size > this.config.avatarMaxBytes) {
      throw new HttpError(400, 'Validation failed', [
        { field: 'avatar', message: 'файл слишком большой (максимум 2 МБ)' },
      ]);
    }

    const current = await User.findById(id);
    if (!current) {
      throw new HttpError(404, 'User not found');
    }

    const directory = path.join(this.config.uploadsDir, 'avatars');
    await fs.mkdir(directory, { recursive: true });
    const filename = `${current._id.toString()}.${extension}`;
    await fs.writeFile(path.join(directory, filename), file.buffer);
    const updated = await User.setAvatar(id, `/uploads/avatars/${filename}`);
    if (!updated) {
      throw new HttpError(404, 'User not found');
    }
    this.invalidateCache();
    this.logger.service(`Аватар обновлен: ${updated.email}`);
    return this.sanitize(updated);
  }

  async findByEmail(email) {
    return User.findByEmail(email);
  }
}

module.exports = UserService;
