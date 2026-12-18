const Joi = require('joi');

const GROUP_PATTERN = /^ББМО-\d{2}-\d{2}$/;

const createUserSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required().messages({
    'string.min': 'минимум 2 символа',
    'string.max': 'максимум 100 символов',
    'string.base': 'должно быть строкой',
    'any.required': 'обязательное поле',
  }),
  email: Joi.string().trim().lowercase().email().required().messages({
    'string.email': 'неверный формат',
    'any.required': 'обязательное поле',
  }),
  group_name: Joi.string().pattern(GROUP_PATTERN).required().messages({
    'string.pattern.base': 'формат ББМО-XX-XX',
    'any.required': 'обязательное поле',
  }),
  age: Joi.number().integer().min(16).max(100).required().messages({
    'number.min': 'от 16 до 100',
    'number.max': 'от 16 до 100',
    'number.base': 'должно быть числом',
    'any.required': 'обязательное поле',
  }),
  course: Joi.number().integer().min(1).max(4).messages({
    'number.min': 'от 1 до 4',
    'number.max': 'от 1 до 4',
    'number.base': 'должно быть числом',
  }),
  password: Joi.string().min(6).max(128).messages({
    'string.min': 'минимум 6 символов',
    'string.max': 'максимум 128 символов',
  }),
});

const updateUserSchema = createUserSchema
  .fork(['name', 'email', 'group_name', 'age', 'course', 'password'], (schema) =>
    schema.optional(),
  )
  .min(1)
  .messages({ 'object.min': 'нужно хотя бы одно поле' });

module.exports = { GROUP_PATTERN, createUserSchema, updateUserSchema };
