const GROUP_PATTERN = /^ББМО-\d{2}-\d{2}$/;
const COLUMNS = 'id, name, group_name, course, grade, created_at';

const SORTS = {
    name_asc: 'name ASC',
    name_desc: 'name DESC',
    grade_asc: 'grade ASC',
    grade_desc: 'grade DESC',
    created_asc: 'created_at ASC',
    created_desc: 'created_at DESC',
};

class ValidationError extends Error {
    constructor(details) {
        super(details.map((item) => item.message).join('; '));
        this.name = 'ValidationError';
        this.details = details;
    }
}

function toNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '') return Number(value);
    return NaN;
}

function validate(data, { partial = false } = {}) {
    const source = data && typeof data === 'object' ? data : {};
    const errors = [];
    const values = {};

    if (source.name !== undefined || !partial) {
        const name = typeof source.name === 'string' ? source.name.trim() : '';
        if (source.name === undefined || source.name === null) {
            errors.push({ field: 'name', message: 'name обязательно' });
        } else if (name.length < 2) {
            errors.push({ field: 'name', message: 'name слишком короткое (мин. 2 символа)' });
        } else if (name.length > 100) {
            errors.push({ field: 'name', message: 'name слишком длинное (макс. 100 символов)' });
        } else {
            values.name = name;
        }
    }

    if (source.group_name !== undefined || !partial) {
        if (typeof source.group_name !== 'string' || !GROUP_PATTERN.test(source.group_name)) {
            errors.push({ field: 'group_name', message: 'group_name не соответствует формату ББМО-XX-XX' });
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
                errors.push({ field: 'grade', message: 'grade должна быть числом от 0 до 5 или NULL' });
            } else {
                values.grade = grade;
            }
        }
    } else if (!partial) {
        values.grade = null;
    }

    if (errors.length > 0) throw new ValidationError(errors);
    return values;
}

function toId(id) {
    const value = Number(id);
    if (!Number.isInteger(value) || value < 1) {
        throw new ValidationError([{ field: 'id', message: 'id должен быть положительным целым числом' }]);
    }
    return value;
}

function toInt(value, fallback, min, max, field) {
    if (value === undefined || value === null || value === '') return fallback;
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
        throw new ValidationError([{ field, message: `${field} должен быть целым числом от ${min} до ${max}` }]);
    }
    return number;
}

function toGradeBound(value, field) {
    if (value === undefined || value === null || value === '') return null;
    const number = toNumber(value);
    if (Number.isNaN(number)) {
        throw new ValidationError([{ field, message: `${field} должен быть числом` }]);
    }
    return number;
}

function escapeLike(text) {
    return text.replace(/[\\%_[]/g, (char) => `\\${char}`);
}

function mapRow(row) {
    if (!row) return null;
    return { ...row, grade: row.grade === null ? null : Number(row.grade) };
}

class StudentDAO {
    constructor(pool) {
        this.pool = pool;
    }

    async ensureSchema() {
        await this.pool.query(`
            IF OBJECT_ID(N'dbo.students', N'U') IS NULL
            CREATE TABLE dbo.students (
                id INT IDENTITY(1,1) PRIMARY KEY,
                name NVARCHAR(100) NOT NULL,
                group_name NVARCHAR(20) NOT NULL,
                course INT NOT NULL,
                grade DECIMAL(3,2) NULL,
                created_at DATETIME2(0) NOT NULL DEFAULT SYSDATETIME()
            )
        `);
    }

    async reset() {
        await this.pool.query('TRUNCATE TABLE students');
    }

    async create(data) {
        const values = validate(data);
        const result = await this.pool.query(
            'INSERT INTO students (name, group_name, course, grade) OUTPUT INSERTED.id VALUES (?, ?, ?, ?)',
            [values.name, values.group_name, values.course, values.grade],
        );
        return this.findById(result.rows[0].id);
    }

    async findById(id) {
        const { rows } = await this.pool.query(`SELECT ${COLUMNS} FROM students WHERE id = ?`, [toId(id)]);
        return mapRow(rows[0]);
    }

    async findAll(options = {}) {
        const limit = toInt(options.limit, 10, 1, 100, 'limit');
        const offset = toInt(options.offset, 0, 0, Number.MAX_SAFE_INTEGER, 'offset');
        const conditions = [];
        const params = [];

        if (options.group_name !== undefined) {
            conditions.push('group_name = ?');
            params.push(options.group_name);
        }
        if (options.course !== undefined) {
            conditions.push('course = ?');
            params.push(toInt(options.course, null, 1, 4, 'course'));
        }
        const gradeMin = toGradeBound(options.grade_min, 'grade_min');
        const gradeMax = toGradeBound(options.grade_max, 'grade_max');
        if (gradeMin !== null) {
            conditions.push('grade >= ?');
            params.push(gradeMin);
        }
        if (gradeMax !== null) {
            conditions.push('grade <= ?');
            params.push(gradeMax);
        }

        const where = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
        const order = SORTS[options.sort] || 'id ASC';
        const orderBy = order === 'id ASC' ? order : `${order}, id ASC`;

        const count = await this.pool.query(`SELECT COUNT(*) AS total FROM students${where}`, params);

        const list = await this.pool.query(
            `SELECT ${COLUMNS} FROM students${where} ORDER BY ${orderBy} OFFSET ? ROWS FETCH NEXT ? ROWS ONLY`,
            [...params, offset, limit],
        );

        const total = Number(count.rows[0].total);
        return {
            data: list.rows.map(mapRow),
            total,
            limit,
            offset,
            page: Math.floor(offset / limit) + 1,
            pages: Math.max(1, Math.ceil(total / limit)),
        };
    }

    async update(id, data) {
        const studentId = toId(id);
        const values = validate(data, { partial: true });
        const fields = Object.keys(values);
        if (fields.length === 0) {
            throw new ValidationError([{ field: 'body', message: 'Нет полей для обновления' }]);
        }
        const assignments = fields.map((field) => `${field} = ?`).join(', ');
        const result = await this.pool.query(
            `UPDATE students SET ${assignments} WHERE id = ?`,
            [...fields.map((field) => values[field]), studentId],
        );
        if (result.affectedRows === 0) return null;
        return this.findById(studentId);
    }

    async delete(id) {
        const result = await this.pool.query('DELETE FROM students WHERE id = ?', [toId(id)]);
        return result.affectedRows > 0;
    }

    async search(query) {
        if (typeof query !== 'string' || query.trim() === '') {
            throw new ValidationError([{ field: 'query', message: 'Строка поиска не должна быть пустой' }]);
        }
        const pattern = `%${escapeLike(query.trim())}%`;
        const { rows } = await this.pool.query(
            `SELECT TOP (100) ${COLUMNS} FROM students WHERE name LIKE ? ESCAPE '\\' ORDER BY name ASC, id ASC`,
            [pattern],
        );
        return rows.map(mapRow);
    }

    async getStats() {
        const totalsResult = await this.pool.query(`
            SELECT COUNT(*) AS total, AVG(grade) AS average, MIN(grade) AS min_grade, MAX(grade) AS max_grade
            FROM students
        `);
        const totals = totalsResult.rows[0];
        const groups = (await this.pool.query(
            'SELECT group_name, COUNT(*) AS [count] FROM students GROUP BY group_name ORDER BY group_name',
        )).rows;
        const courses = (await this.pool.query(
            'SELECT course, COUNT(*) AS [count] FROM students GROUP BY course ORDER BY course',
        )).rows;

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
}

module.exports = { StudentDAO, ValidationError, validate };
