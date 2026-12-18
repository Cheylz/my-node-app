const COLUMNS = 'id, name, group_name, course, grade, created_at';
const UPDATABLE = ['name', 'group_name', 'course', 'grade'];

function mapRow(row) {
    if (!row) return null;
    return { ...row, grade: row.grade === null ? null : Number(row.grade) };
}

function buildWhere(filters = {}) {
    const conditions = [];
    const params = [];
    if (filters.group_name !== undefined) {
        conditions.push('group_name = ?');
        params.push(filters.group_name);
    }
    if (filters.course !== undefined) {
        conditions.push('course = ?');
        params.push(filters.course);
    }
    return { where: conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '', params };
}

async function findAll(db, { filters, limit, offset }) {
    const { where, params } = buildWhere(filters);
    const { rows } = await db.query(
        `SELECT ${COLUMNS} FROM students${where} ORDER BY id ASC OFFSET ? ROWS FETCH NEXT ? ROWS ONLY`,
        [...params, offset, limit],
    );
    return rows.map(mapRow);
}

async function count(db, filters) {
    const { where, params } = buildWhere(filters);
    const { rows } = await db.query(`SELECT COUNT(*) AS total FROM students${where}`, params);
    return Number(rows[0].total);
}

async function findById(db, id) {
    const { rows } = await db.execute(`SELECT ${COLUMNS} FROM students WHERE id = ?`, [id]);
    return mapRow(rows[0]);
}

async function insert(db, values) {
    const result = await db.execute(
        'INSERT INTO students (name, group_name, course, grade) OUTPUT INSERTED.id VALUES (?, ?, ?, ?)',
        [values.name, values.group_name, values.course, values.grade === undefined ? null : values.grade],
    );
    return result.rows[0].id;
}

async function update(db, id, values) {
    const fields = UPDATABLE.filter((field) => values[field] !== undefined);
    if (fields.length === 0) return 0;
    const assignments = fields.map((field) => `${field} = ?`).join(', ');
    const result = await db.execute(
        `UPDATE students SET ${assignments} WHERE id = ?`,
        [...fields.map((field) => values[field]), id],
    );
    return result.affectedRows;
}

async function remove(db, id) {
    const result = await db.execute('DELETE FROM students WHERE id = ?', [id]);
    return result.affectedRows;
}

async function stats(db) {
    const totals = (await db.query(`
        SELECT COUNT(*) AS total, AVG(grade) AS average, MIN(grade) AS min_grade, MAX(grade) AS max_grade
        FROM students
    `)).rows[0];
    const groups = (await db.query('SELECT group_name, COUNT(*) AS [count] FROM students GROUP BY group_name ORDER BY group_name')).rows;
    const courses = (await db.query('SELECT course, COUNT(*) AS [count] FROM students GROUP BY course ORDER BY course')).rows;
    return { totals, groups, courses };
}

module.exports = { findAll, count, findById, insert, update, remove, stats };
