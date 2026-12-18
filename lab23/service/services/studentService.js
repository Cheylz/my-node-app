const Joi = require('joi');
const { HttpError } = require('../lib/httpError');

const GROUP_PATTERN = /^ББМО-\d{2}-\d{2}$/;
const SORT_VALUES = [
  'name',
  '-name',
  'grade',
  '-grade',
  'course',
  '-course',
  'created_at',
  '-created_at',
  'group_name',
  '-group_name',
];

const listQuerySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(100).default(10),
  offset: Joi.number().integer().min(0).default(0),
  sort: Joi.string()
    .valid(...SORT_VALUES)
    .default('-created_at'),
  group_name: Joi.string().pattern(GROUP_PATTERN),
  course: Joi.number().integer().min(1).max(4),
});

const searchQuerySchema = Joi.object({
  q: Joi.string().trim().min(2).max(100).required(),
  limit: Joi.number().integer().min(1).max(50).default(10),
});

function validateQuery(schema, query) {
  const { error, value } = schema.validate(query, {
    abortEarly: false,
    stripUnknown: true,
    convert: true,
  });
  if (error) {
    const details = error.details.map((detail) => ({
      field: detail.path.join('.'),
      message: detail.message,
    }));
    throw new HttpError(400, 'Validation failed', details);
  }
  return value;
}

class StudentService {
  constructor(dao) {
    this.dao = dao;
  }

  async list(query) {
    const options = validateQuery(listQuerySchema, query);
    return this.dao.findAll(options);
  }

  async getById(id) {
    const student = await this.dao.findById(id);
    if (!student) {
      throw new HttpError(404, 'Student not found');
    }
    return student;
  }

  async create(payload) {
    return this.dao.create(payload);
  }

  async update(id, payload) {
    const student = await this.dao.update(id, payload);
    if (!student) {
      throw new HttpError(404, 'Student not found');
    }
    return student;
  }

  async remove(id) {
    const deleted = await this.dao.delete(id);
    if (deleted === 0) {
      throw new HttpError(404, 'Student not found');
    }
    return { id, deleted: true };
  }

  async search(query) {
    const options = validateQuery(searchQuerySchema, query);
    return this.dao.search(options.q, options.limit);
  }

  async getStats() {
    return this.dao.getStats();
  }

  async batchCreate(items) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new HttpError(400, 'Validation failed', [
        { field: 'body', message: 'ожидается непустой массив студентов' },
      ]);
    }
    if (items.length > 1000) {
      throw new HttpError(400, 'Validation failed', [
        { field: 'body', message: 'максимум 1000 документов за одну вставку' },
      ]);
    }
    const result = await this.dao.batchCreate(items);
    return { inserted: result.inserted, transaction: 'committed' };
  }
}

module.exports = StudentService;
