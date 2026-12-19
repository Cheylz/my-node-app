async function findAll(db) {
    const { rows } = await db.query(`
        SELECT g.id, g.name, g.curator, g.created_at, COUNT(s.id) AS students
        FROM student_groups g
        LEFT JOIN students s ON s.group_name = g.name
        GROUP BY g.id, g.name, g.curator, g.created_at
        ORDER BY g.name
    `);
    return rows.map((row) => ({ ...row, students: Number(row.students) }));
}

async function findById(db, id) {
    const { rows } = await db.execute('SELECT id, name, curator, created_at FROM student_groups WHERE id = ?', [id]);
    return rows[0] || null;
}

async function insert(db, { name, curator }) {
    const result = await db.execute(
        'INSERT INTO student_groups (name, curator) OUTPUT INSERTED.id VALUES (?, ?)',
        [name, curator],
    );
    return result.rows[0].id;
}

module.exports = { findAll, findById, insert };
