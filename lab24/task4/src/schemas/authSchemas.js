const Joi = require('joi');
const { GROUP_PATTERN } = require('./userSchemas');

const registerSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required().messages({
    'string.min': 'минимум 2 символа',
    'string.max': 'максимум 100 символов',
    'any.required': 'обязательное поле',
  }),
  email: Joi.string().trim().lowercase().email().required().messages({
    'string.email': 'неверный формат',
    'any.required': 'обязательное поле',
  }),
  password: Joi.string().min(6).max(128).required().messages({
    'string.min': 'минимум 6 символов',
    'string.max': 'максимум 128 символов',
    'any.required': 'обязательное поле',
  }),
  group_name: Joi.string().pattern(GROUP_PATTERN).default('ББМО-01-23').messages({
    'string.pattern.base': 'формат ББМО-XX-XX',
  }),
  age: Joi.number().integer().min(16).max(100).default(18).messages({
    'number.min': 'от 16 до 100',
    'number.max': 'от 16 до 100',
  }),
  course: Joi.number().integer().min(1).max(4).messages({
    'number.min': 'от 1 до 4',
    'number.max': 'от 1 до 4',
  }),
});

const loginSchema = Joi.object({
  email: Joi.string().trim().lowercase().email().required().messages({
    'string.email': 'неверный формат',
    'any.required': 'обязательное поле',
  }),
  password: Joi.string().min(1).max(128).required().messages({
    'any.required': 'обязательное поле',
  }),
});

const refreshSchema = Joi.object({
  refreshToken: Joi.string().min(10).required().messages({
    'any.required': 'обязательное поле',
    'string.min': 'неверный токен',
  }),
});

module.exports = { registerSchema, loginSchema, refreshSchema };
