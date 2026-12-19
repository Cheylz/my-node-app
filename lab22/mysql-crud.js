const { GROUP, createPool, createConnection, title } = require('./db');
const { printAuthor } = require('./lib/author');

const TEMP_GROUP = 'ББМО-99-99';
const INJECTION_PAYLOAD = "'; DROP TABLE injection_victim; -- ";
let pool;

const formatGrade = (grade) => (grade === null ? 'NULL' : Number(grade).toFixed(2));

function valuesList(rows) {
    return {
        placeholders: rows.map((row) => `(${row.map(() => '?').join(', ')})`).join(', '),
        params: rows.flat(),
    };
}

async function createTable() {
    title('Создание таблицы');
    await pool.query("IF OBJECT_ID(N'dbo.students', N'U') IS NOT NULL DROP TABLE dbo.students");
    await pool.query(`
        CREATE TABLE dbo.students (
            id INT IDENTITY(1,1) PRIMARY KEY,
            name NVARCHAR(100) NOT NULL,
            group_name NVARCHAR(20) NOT NULL,
            course INT NOT NULL,
            grade DECIMAL(3,2) NULL,
            created_at DATETIME2(0) NOT NULL DEFAULT SYSDATETIME()
        )
    `);
    console.log('✔ Таблица students создана');
}

async function insertDemo() {
    title('INSERT');
    const one = await pool.query(
        'INSERT INTO students (name, group_name, course, grade) OUTPUT INSERTED.id VALUES (?, ?, ?, ?)',
        ['Иван', GROUP, 2, 4.5],
    );
    console.log(`✔ Вставлен студент: insertId=${one.rows[0].id}, affectedRows=${one.affectedRows}`);

    const rows = [
        ['Мария', GROUP, 2, 3.8],
        ['Петр', GROUP, 3, 4.2],
        ['Анна', 'ББМО-02-23', 1, 4.9],
    ];
    const { placeholders, params } = valuesList(rows);
    const many = await pool.query(`INSERT INTO students (name, group_name, course, grade) VALUES ${placeholders}`, params);
    console.log(`✔ Вставлено ${rows.length} студента: affectedRows=${many.affectedRows}`);
}

async function selectDemo() {
    title('SELECT');
    const all = await pool.query('SELECT id, name, group_name, grade FROM students');
    console.log('Все студенты:');
    all.rows.forEach((s) => console.log(`id=${s.id}, name=${s.name}, group=${s.group_name}, grade=${formatGrade(s.grade)}`));

    const sorted = await pool.query(
        'SELECT id, name, grade FROM students WHERE group_name = ? ORDER BY grade DESC',
        [GROUP],
    );
    console.log(`Студенты группы ${GROUP} (сортировка по grade):`);
    sorted.rows.forEach((s) => console.log(`id=${s.id}, name=${s.name}, grade=${formatGrade(s.grade)}`));

    const limit = 2;
    const offset = 1;
    const page = await pool.query(
        'SELECT id, name, grade FROM students ORDER BY id OFFSET ? ROWS FETCH NEXT ? ROWS ONLY',
        [offset, limit],
    );
    console.log(`Пагинация (OFFSET ${offset} ROWS FETCH NEXT ${limit} ROWS ONLY):`);
    page.rows.forEach((s) => console.log(`id=${s.id}, name=${s.name}, grade=${formatGrade(s.grade)}`));
}

const differs = (a, b) => (a === null) !== (b === null) || (a !== null && Number(a) !== Number(b));

async function updateGrade(id, grade) {
    const result = await pool.query(
        'UPDATE students SET grade = ? OUTPUT deleted.grade AS old_grade, inserted.grade AS new_grade WHERE id = ?',
        [grade, id],
    );
    const changedRows = result.rows.filter((row) => differs(row.old_grade, row.new_grade)).length;
    return { affectedRows: result.affectedRows, changedRows };
}

async function updateDemo() {
    title('UPDATE');
    const first = await updateGrade(1, 4.8);
    console.log(`✔ Обновлён студент id=1: affectedRows=${first.affectedRows}, changedRows=${first.changedRows}`);
    const second = await updateGrade(1, 4.8);
    console.log(`✔ Повторное обновление: affectedRows=${second.affectedRows}, changedRows=${second.changedRows}`);
    console.log('affectedRows считает найденные строки, changedRows (через OUTPUT deleted/inserted) только реально изменённые');
}

async function deleteDemo() {
    title('DELETE');
    const one = await pool.query('DELETE FROM students WHERE id = ?', [1]);
    console.log(`✔ Удалён студент id=1: affectedRows=${one.affectedRows}`);

    const { placeholders, params } = valuesList([['Временный 1', TEMP_GROUP, 1, 3.0], ['Временный 2', TEMP_GROUP, 1, 3.5]]);
    await pool.query(`INSERT INTO students (name, group_name, course, grade) VALUES ${placeholders}`, params);
    const group = await pool.query('DELETE FROM students WHERE group_name = ?', [TEMP_GROUP]);
    console.log(`✔ Удалены все студенты группы ${TEMP_GROUP}: affectedRows=${group.affectedRows}`);
    console.log('Условие WHERE обязательно: без него DELETE удалит всю таблицу');
}

async function prepareVictim(connection) {
    await connection.query("IF OBJECT_ID(N'dbo.injection_victim', N'U') IS NOT NULL DROP TABLE dbo.injection_victim");
    await connection.query('CREATE TABLE dbo.injection_victim (id INT IDENTITY(1,1) PRIMARY KEY, name NVARCHAR(50) NOT NULL)');
    await connection.query("INSERT INTO injection_victim (name) VALUES (N'Иван'), (N'Мария'), (N'Петр')");
}

async function tableExists(connection, name) {
    const { rows } = await connection.query("SELECT CASE WHEN OBJECT_ID(?, N'U') IS NULL THEN 0 ELSE 1 END AS found", [name]);
    return rows[0].found > 0;
}

async function injectionDemo() {
    title('Защита от SQL-инъекции');
    console.log('Для демонстрации используется отдельная таблица injection_victim, таблица students не затрагивается');
    console.log('В T-SQL несколько команд в одном пакете выполняются без каких-либо особых настроек соединения');

    const unsafe = await createConnection();
    try {
        await prepareVictim(unsafe);

        const loginPayload = "' OR '1'='1";
        const loginSql = `SELECT * FROM injection_victim WHERE name = '${loginPayload}'`;
        const leaked = await unsafe.query(loginSql);
        console.log(`Условие всегда истинно: "${loginPayload}"`);
        console.log(`✖ Конкатенация вернула ${leaked.rows.length} строки вместо 0`);

        console.log(`Попытка инъекции: "${INJECTION_PAYLOAD.trim()}"`);
        const unsafeSql = `SELECT * FROM injection_victim WHERE name = '${INJECTION_PAYLOAD}'`;
        console.log(`Небезопасный запрос: ${unsafeSql}`);
        try {
            await unsafe.query(unsafeSql);
        } catch (err) {
            console.log(`Сервер вернул ошибку: ${err.message}`);
        }
        const survived = await tableExists(unsafe, 'dbo.injection_victim');
        console.log(survived
            ? '✔ Таблица осталась на месте'
            : '✖ Конкатенация привела к удалению таблицы injection_victim');

        await prepareVictim(unsafe);
        const safeLogin = await pool.query('SELECT * FROM injection_victim WHERE name = ?', [loginPayload]);
        const safeDrop = await pool.query('SELECT * FROM injection_victim WHERE name = ?', [INJECTION_PAYLOAD]);
        console.log(`✔ Параметризованный запрос безопасен: найдено ${safeLogin.rows.length} и ${safeDrop.rows.length} строк`);
        const stillThere = await tableExists(unsafe, 'dbo.injection_victim');
        console.log(stillThere ? '✔ Таблица injection_victim цела' : '✖ Таблица удалена');
    } finally {
        await unsafe.query("IF OBJECT_ID(N'dbo.injection_victim', N'U') IS NOT NULL DROP TABLE dbo.injection_victim");
        await unsafe.end();
    }
}

async function main() {
    printAuthor();
    try {
        pool = await createPool();
        await createTable();
        await insertDemo();
        await selectDemo();
        await updateDemo();
        await deleteDemo();
        await injectionDemo();
    } catch (err) {
        console.error(`✖ Ошибка [${err.code || 'UNKNOWN'}]: ${err.message}`);
        process.exitCode = 1;
    } finally {
        if (pool) await pool.end();
    }
}

main();
