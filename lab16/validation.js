
const Joi = require('joi');
const { GENRES, isValidIsbn13, normalizeIsbn } = require('./booksGenerator');
const { HttpError } = require('./errors');

const MIN_YEAR = 1450;                                   
const currentYear = () => new Date().getFullYear();

const isbnRule = (value, helpers) => (isValidIsbn13(value) ? normalizeIsbn(value) : helpers.error('isbn.invalid'));

function bookSchema(partial = false) {
    const req = schema => (partial ? schema.optional() : schema.required());
    return Joi.object({
        title: req(Joi.string().trim().min(1).max(200)),
        author: req(Joi.string().trim().min(1).max(120)),
        year: req(Joi.number().integer().min(MIN_YEAR).custom((v, h) => (v > currentYear() ? h.error('year.future') : v))),
        genre: req(Joi.string().trim().lowercase().valid(...GENRES)),
        isbn: Joi.string().custom(isbnRule),
        copiesTotal: Joi.number().integer().min(0).max(1000),
    }).min(partial ? 1 : 0).messages({
        'isbn.invalid': 'Некорректный ISBN-13 (нужно 13 цифр с верной контрольной цифрой)',
        'year.future': 'Год издания не может быть больше текущего',
        'any.only': `Жанр должен быть одним из: ${GENRES.join(', ')}`,
        'object.min': 'Нужно передать хотя бы одно поле',
        'string.empty': 'Поле не должно быть пустым',
        'any.required': 'Обязательное поле "{#label}" не передано',
    });
}

const registerSchema = Joi.object({
    email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).required(),
    password: Joi.string().min(6).max(72).required(),
    name: Joi.string().trim().min(2).max(60).required(),
});

const loginSchema = Joi.object({
    email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).required(),
    password: Joi.string().required(),
});

const reviewSchema = Joi.object({
    rating: Joi.number().integer().min(1).max(5).required(),
    comment: Joi.string().trim().max(1000).allow('').default(''),
});

const roleSchema = Joi.object({ role: Joi.string().valid('user', 'admin').required() });

function validateValue(schema, value) {
    const { error, value: clean } = schema.validate(value, { abortEarly: false, stripUnknown: true, convert: true });
    if (error) {
        throw new HttpError(400, error.details.map(d => d.message.replace(/"/g, '')).join('; '));
    }
    return clean;
}

const validate = schema => (req, res, next) => {
    try {
        req.body = validateValue(schema, req.body);
        next();
    } catch (err) {
        next(err);
    }
};

module.exports = { bookSchema, registerSchema, loginSchema, reviewSchema, roleSchema, validate, validateValue };
