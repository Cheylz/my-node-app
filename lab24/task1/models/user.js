const Joi = require('joi');
const { HttpError } = require('../errors');

const GROUP_PATTERN = /^ББМО-\d{2}-\d{2}$/;

const createSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required(),
  email: Joi.string().trim().lowercase().email().required(),
  group_name: Joi.string().pattern(GROUP_PATTERN).required(),
  age: Joi.number().integer().min(16).max(100).required(),
  course: Joi.number().integer().min(1).max(4).optional(),
});

const updateSchema = createSchema
  .fork(['name', 'email', 'group_name', 'age', 'course'], (schema) => schema.optional())
  .min(1);

class User {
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
}

module.exports = User;
