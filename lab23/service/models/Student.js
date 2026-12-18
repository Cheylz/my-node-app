const Joi = require('joi');
const { HttpError } = require('../lib/httpError');

const GROUP_PATTERN = /^ББМО-\d{2}-\d{2}$/;

const createSchema = Joi.object({
  name: Joi.string().min(2).max(100).required(),
  email: Joi.string().email().required(),
  group_name: Joi.string().pattern(GROUP_PATTERN).required(),
  course: Joi.number().integer().min(1).max(4).required(),
  grade: Joi.number().min(0).max(5).required(),
  tags: Joi.array().items(Joi.string().max(50)).default([]),
});

const updateSchema = createSchema
  .fork(['name', 'email', 'group_name', 'course', 'grade', 'tags'], (schema) =>
    schema.optional(),
  )
  .min(1);

class Student {
  static validate(data, { partial = false } = {}) {
    const schema = partial ? updateSchema : createSchema;
    const { error, value } = schema.validate(data, {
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

  static toDocument(data) {
    const now = new Date();
    return {
      ...data,
      created_at: now,
      updated_at: now,
    };
  }

  static jsonSchema() {
    return {
      bsonType: 'object',
      required: ['name', 'email', 'group_name', 'course', 'grade', 'created_at'],
      properties: {
        name: { bsonType: 'string', minLength: 2, maxLength: 100 },
        email: { bsonType: 'string', pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$' },
        group_name: { bsonType: 'string', pattern: '^ББМО-[0-9]{2}-[0-9]{2}$' },
        course: { bsonType: 'int', minimum: 1, maximum: 4 },
        grade: { bsonType: ['double', 'int'], minimum: 0, maximum: 5 },
        tags: { bsonType: 'array', items: { bsonType: 'string' } },
        created_at: { bsonType: 'date' },
        updated_at: { bsonType: 'date' },
      },
    };
  }
}

module.exports = Student;
