const config = require('../config');
const { HttpError } = require('./httpError');

const GROUP_PATTERN = /^ББМО-\d{2}-\d{2}$/;

function toNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '') return Number(value);
    return NaN;
}

function checkStudent(data, { partial = false } = {}) {
    const source = data && typeof data === 'object' && !Array.isArray(data) ? data : null;
    if (source === null) {
        return { values: {}, errors: [{ field: 'body', message: 'Тело запроса должно быть JSON-объектом' }] };
    }
    const errors = [];
    const values = {};

    if (source.name !== undefined || !partial) {
        const name = typeof source.name === 'string' ? source.name.trim() : '';
        if (name.length < 2 || name.length > 100) {
            errors.push({ field: 'name', message: 'name обязательно, от 2 до 100 символов' });
        } else {
            values.name = name;
        }
    }

    if (source.group_name !== undefined || !partial) {
        if (typeof source.group_name !== 'string' || !GROUP_PATTERN.test(source.group_name)) {
            errors.push({ field: 'group_name', message: 'group_name должно быть в формате ББМО-XX-XX' });
        } else {
            values.group_name = source.group_name;
        }
    }

    if (source.course !== undefined || !partial) {
        const course = toNumber(source.course);
        if (!Number.isInteger(course) || course < 1 || course > 4) {
            errors.push({ field: 'course', message: 'course должен быть целым числом от 1 до 4' });
        } else {
            values.course = course;
        }
    }

    if (source.grade !== undefined) {
        if (source.grade === null) {
            values.grade = null;
        } else {
            const grade = toNumber(source.grade);
            if (Number.isNaN(grade) || grade < 0 || grade > 5) {
                errors.push({ field: 'grade', message: 'grade должна быть числом от 0 до 5 или null' });
            } else {
                values.grade = grade;
            }
        }
    } else if (!partial) {
        values.grade = null;
    }

    return { values, errors };
}

function validateStudent(data, options) {
    const { values, errors } = checkStudent(data, options);
    if (errors.length > 0) throw new HttpError(400, 'Validation failed', errors);
    return values;
}

function validateId(raw) {
    const id = Number(raw);
    if (!Number.isInteger(id) || id < 1) {
        throw new HttpError(400, 'Validation failed', [
            { field: 'id', message: 'id должен быть положительным целым числом' },
        ]);
    }
    return id;
}

function parsePagination(query) {
    const errors = [];
    const read = (field, fallback, min, max) => {
        if (query[field] === undefined || query[field] === '') return fallback;
        const value = Number(query[field]);
        if (!Number.isInteger(value) || value < min || value > max) {
            errors.push({ field, message: `${field} должен быть целым числом от ${min} до ${max}` });
            return fallback;
        }
        return value;
    };
    const limit = read('limit', 10, 1, config.maxPageSize);
    const offset = read('offset', 0, 0, Number.MAX_SAFE_INTEGER);
    if (errors.length > 0) throw new HttpError(400, 'Validation failed', errors);
    return { limit, offset };
}

function validateGroup(data) {
    const source = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    const errors = [];
    if (typeof source.name !== 'string' || !GROUP_PATTERN.test(source.name)) {
        errors.push({ field: 'name', message: 'name должно быть в формате ББМО-XX-XX' });
    }
    if (source.curator !== undefined && source.curator !== null
        && (typeof source.curator !== 'string' || source.curator.length > 100)) {
        errors.push({ field: 'curator', message: 'curator должен быть строкой до 100 символов' });
    }
    if (errors.length > 0) throw new HttpError(400, 'Validation failed', errors);
    return { name: source.name, curator: source.curator || null };
}

module.exports = { checkStudent, validateStudent, validateId, parsePagination, validateGroup };
