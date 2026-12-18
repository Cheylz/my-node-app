const Joi = require('joi');

const GROUP_PATTERN = /^ББМО-\d{2}-\d{2}$/;

const SORT_VALUES = [
  'name',
  '-name',
  'age',
  '-age',
  'created_at',
  '-created_at',
  'course',
  '-course',
  'group_name',
  '-group_name',
];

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

const listUsersQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1).messages({
    'number.min': 'должно быть больше 0',
    'number.integer': 'должно быть целым числом',
    'number.base': 'должно быть числом',
  }),
  limit: Joi.number().integer().min(1).max(100).default(10).messages({
    'number.max': 'максимум 100',
    'number.min': 'минимум 1',
    'number.integer': 'должно быть целым числом',
    'number.base': 'должно быть числом',
  }),
  group_name: Joi.string().pattern(GROUP_PATTERN).messages({
    'string.pattern.base': 'формат ББМО-XX-XX',
  }),
  course: Joi.number().integer().min(1).max(4).messages({
    'number.min': 'от 1 до 4',
    'number.max': 'от 1 до 4',
    'number.base': 'должно быть числом',
  }),
  age_min: Joi.number().integer().min(16).max(100).messages({
    'number.min': 'от 16 до 100',
    'number.max': 'от 16 до 100',
    'number.base': 'должно быть числом',
  }),
  age_max: Joi.number().integer().min(16).max(100).messages({
    'number.min': 'от 16 до 100',
    'number.max': 'от 16 до 100',
    'number.base': 'должно быть числом',
  }),
  sort: Joi.string()
    .valid(...SORT_VALUES)
    .default('-created_at')
    .messages({ 'any.only': 'недопустимое поле сортировки' }),
  search: Joi.string().trim().min(2).max(100).messages({
    'string.min': 'минимум 2 символа',
    'string.max': 'максимум 100 символов',
  }),
});

const searchQuerySchema = Joi.object({
  q: Joi.string().trim().min(2).max(100).required().messages({
    'string.min': 'минимум 2 символа',
    'string.max': 'максимум 100 символов',
    'any.required': 'обязательное поле',
  }),
  limit: Joi.number().integer().min(1).max(50).default(20).messages({
    'number.min': 'минимум 1',
    'number.max': 'максимум 50',
    'number.base': 'должно быть числом',
  }),
});

const exportQuerySchema = listUsersQuerySchema.keys({
  format: Joi.string().valid('csv', 'json').default('csv').messages({
    'any.only': 'формат только csv или json',
  }),
});

const importUsersSchema = Joi.object({
  users: Joi.array().items(createUserSchema).min(1).max(1000).required().messages({
    'array.min': 'минимум 1 пользователь',
    'array.max': 'максимум 1000 пользователей',
    'array.base': 'должно быть массивом',
    'any.required': 'обязательное поле',
  }),
});

module.exports = {
  GROUP_PATTERN,
  SORT_VALUES,
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema,
  searchQuerySchema,
  exportQuerySchema,
  importUsersSchema,
};
