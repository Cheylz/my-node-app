const Student = require('../models/Student');
const config = require('../config');
const { HttpError } = require('../lib/httpError');
const { validateStudent, checkStudent, validateId, parsePagination } = require('../lib/validation');

function parseFilters(query) {
    const filters = {};
    if (query.group_name !== undefined) filters.group_name = String(query.group_name);
    if (query.course !== undefined) {
        const course = Number(query.course);
        if (!Number.isInteger(course) || course < 1 || course > 4) {
            throw new HttpError(400, 'Validation failed', [
                { field: 'course', message: 'course должен быть целым числом от 1 до 4' },
            ]);
        }
        filters.course = course;
    }
    return filters;
}

function paginate(total, limit, offset) {
    return { total, limit, offset, pages: Math.max(1, Math.ceil(total / limit)) };
}

async function list(db, query) {
    const { limit, offset } = parsePagination(query);
    const filters = parseFilters(query);
    const [data, total] = await Promise.all([
        Student.findAll(db, { filters, limit, offset }),
        Student.count(db, filters),
    ]);
    return { data, pagination: paginate(total, limit, offset) };
}

async function getById(db, rawId) {
    const id = validateId(rawId);
    const student = await Student.findById(db, id);
    if (!student) throw new HttpError(404, `Студент с id=${id} не найден`);
    return { data: student };
}

async function create(db, body) {
    const values = validateStudent(body);
    const id = await Student.insert(db, values);
    return { data: await Student.findById(db, id) };
}

async function update(db, rawId, body) {
    const id = validateId(rawId);
    const values = validateStudent(body, { partial: true });
    if (Object.keys(values).length === 0) {
        throw new HttpError(400, 'Validation failed', [{ field: 'body', message: 'Нет полей для обновления' }]);
    }
    const affected = await Student.update(db, id, values);
    if (affected === 0) throw new HttpError(404, `Студент с id=${id} не найден`);
    return { data: await Student.findById(db, id) };
}

async function remove(db, rawId) {
    const id = validateId(rawId);
    const affected = await Student.remove(db, id);
    if (affected === 0) throw new HttpError(404, `Студент с id=${id} не найден`);
    return { deleted: true, id };
}

async function stats(db) {
    const { totals, groups, courses } = await Student.stats(db);
    const byGroup = {};
    groups.forEach((row) => {
        byGroup[row.group_name] = Number(row.count);
    });
    const byCourse = {};
    courses.forEach((row) => {
        byCourse[row.course] = Number(row.count);
    });
    return {
        total: Number(totals.total),
        averageGrade: totals.average === null ? null : Math.round(Number(totals.average) * 100) / 100,
        minGrade: totals.min_grade === null ? null : Number(totals.min_grade),
        maxGrade: totals.max_grade === null ? null : Number(totals.max_grade),
        byGroup,
        byCourse,
    };
}

async function batchCreate(db, items) {
    if (!Array.isArray(items) || items.length === 0) {
        throw new HttpError(400, 'Validation failed', [{ field: 'body', message: 'Ожидается непустой массив студентов' }]);
    }
    if (items.length > config.maxBatchSize) {
        throw new HttpError(400, 'Validation failed', [
            { field: 'body', message: `Не более ${config.maxBatchSize} студентов за один запрос` },
        ]);
    }

    const errors = [];
    const prepared = items.map((item, index) => {
        const result = checkStudent(item);
        result.errors.forEach((error) => errors.push({ ...error, field: `[${index}].${error.field}` }));
        return result.values;
    });
    if (errors.length > 0) {
        const error = new HttpError(400, 'Validation failed', errors);
        error.transaction = 'not started';
        throw error;
    }

    try {
        const created = await db.transaction(async (tx) => {
            for (const values of prepared) {
                await Student.insert(tx, values);
            }
            return prepared.length;
        });
        return { created, transaction: 'committed' };
    } catch (err) {
        err.transaction = 'rolled back';
        throw err;
    }
}

module.exports = { list, getById, create, update, remove, stats, batchCreate };
