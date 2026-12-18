const Group = require('../models/Group');
const Student = require('../models/Student');
const { HttpError } = require('../lib/httpError');
const { validateGroup, validateId, parsePagination } = require('../lib/validation');

async function list(db) {
    return { data: await Group.findAll(db) };
}

async function create(db, body) {
    const values = validateGroup(body);
    const id = await Group.insert(db, values);
    return { data: await Group.findById(db, id) };
}

async function students(db, rawId, query) {
    const id = validateId(rawId);
    const group = await Group.findById(db, id);
    if (!group) throw new HttpError(404, `Группа с id=${id} не найдена`);

    const { limit, offset } = parsePagination(query);
    const filters = { group_name: group.name };
    const [data, total] = await Promise.all([
        Student.findAll(db, { filters, limit, offset }),
        Student.count(db, filters),
    ]);
    return {
        group,
        data,
        pagination: { total, limit, offset, pages: Math.max(1, Math.ceil(total / limit)) },
    };
}

module.exports = { list, create, students };
