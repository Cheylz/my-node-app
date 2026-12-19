const { fork } = require('child_process');
const { printAuthor } = require('./lib/author');
const { config, createPool, createConnection, errorCode, category, title, plural } = require('./db');
const { sql, sqlNumber } = require('./sqlserver');

const BIG_ROWS = 100000;
const BATCH_ROWS = 2000;
const HEAP_LIMIT_MB = Number(process.env.LAB22_HEAP_MB) || 64;
const CRITICAL = new Set(['PROTOCOL_CONNECTION_LOST', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE']);
const CITIES = ['Москва', 'Казань', 'Тверь', 'Самара', 'Омск', 'Уфа', 'Пермь', 'Томск'];
const PAYLOAD_TEXT = 'Лабораторная работа по потокам данных SQL Server, группа ББМО-01-23. '.repeat(6);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seconds = (ms) => (ms / 1000).toFixed(1);

async function expectError(action, message) {
    try {
        await action();
        console.log(`Ошибка не возникла: ${message({ message: '' })}`);
    } catch (err) {
        const code = errorCode(err);
        const number = sqlNumber(err);
        console.log(`[${code}] (${category(code)}) ${message(err)}${number ? ` [SQL Server: ${number}]` : ''}`);
    }
}

const DEMO_TABLES = ['demo_students_fk', 'demo_groups', 'demo_errors'];

async function dropDemoTables(pool) {
    for (const name of DEMO_TABLES) {
        await pool.query(`IF OBJECT_ID(N'dbo.${name}', N'U') IS NOT NULL DROP TABLE dbo.${name}`);
    }
}

async function prepareDemoTables(pool) {
    await dropDemoTables(pool);
    await pool.query('CREATE TABLE demo_errors (id INT PRIMARY KEY, name NVARCHAR(50) NOT NULL)');
    await pool.query('CREATE TABLE demo_groups (id INT PRIMARY KEY, name NVARCHAR(20) NOT NULL)');
    await pool.query(`
        CREATE TABLE demo_students_fk (
            id INT IDENTITY(1,1) PRIMARY KEY,
            name NVARCHAR(50) NOT NULL,
            group_id INT NOT NULL,
            CONSTRAINT fk_demo_group FOREIGN KEY (group_id) REFERENCES demo_groups (id)
        )
    `);
    await pool.query("INSERT INTO demo_errors (id, name) VALUES (1, N'Иван')");
}

async function demoErrors(pool) {
    title('Демонстрация ошибок');
    console.log('Категории: сетевые (ECONNREFUSED, ETIMEDOUT, PROTOCOL_CONNECTION_LOST), аутентификация (ER_ACCESS_DENIED_ERROR),');
    console.log('синтаксис (ER_PARSE_ERROR), конфликты (ER_DUP_ENTRY), ограничения (ER_BAD_NULL_ERROR, ER_NO_REFERENCED_ROW_2)');
    console.log('Коды приведены к именам из методички, в квадратных скобках указан номер ошибки SQL Server');
    console.log('');

    await prepareDemoTables(pool);
    try {
        await expectError(
            async () => (await createConnection({ host: '127.0.0.1', port: 9999, instance: '' })).end(),
            () => 'Сервер недоступен: 127.0.0.1:9999',
        );
        await expectError(
            async () => (await createConnection({ password: 'wrong-password' })).end(),
            () => `Неверный пароль для пользователя ${config.user}`,
        );
        await expectError(
            () => pool.query('SELECT * FRM students'),
            () => 'Синтаксическая ошибка: SELECT * FRM students',
        );
        await expectError(
            () => pool.query('INSERT INTO demo_errors (id, name) VALUES (?, ?)', [1, 'Дубликат']),
            () => 'Дублирование ключа: id=1',
        );
        await expectError(
            () => pool.query('INSERT INTO demo_errors (id, name) VALUES (2, NULL)'),
            (err) => {
                const column = /column '([^']+)'/i.exec(err.message || '');
                return `NULL в NOT NULL столбце: ${column ? column[1] : 'name'}`;
            },
        );
        await expectError(
            () => pool.query('INSERT INTO demo_students_fk (name, group_id) VALUES (?, ?)', ['Иван', 999]),
            () => 'Нарушение внешнего ключа: группы group_id=999 не существует',
        );
    } finally {
        await dropDemoTables(pool);
    }
}

async function poolErrors() {
    title('Обработка ошибок пула');
    let pool;
    let recreation = null;

    const handleError = (err) => {
        const code = errorCode(err);
        console.log(`[POOL ERROR] ${code}`);
        if (CRITICAL.has(code) && recreation === null) {
            recreation = recreate();
        }
    };

    const build = () => createPool({ poolLimit: 3, onError: handleError });

    const recreate = async () => {
        console.log('[POOL] Пересоздание пула...');
        const old = pool;
        pool = await build();
        old.end().catch(() => {});
        await pool.query('SELECT 1 AS ok');
        console.log('✔ Новый пул создан и отвечает на запросы');
    };

    pool = await build();

    const tx = await pool.beginTransaction();
    const held = await tx.query('SELECT @@SPID AS id');
    const id = held.rows[0].id;

    console.log(`Сессия пула: ${id}. Сервер принудительно закрывает её командой KILL`);
    const admin = await createConnection();
    try {
        await admin.query(`KILL ${Number(id)}`);
        console.log('Соединение разорвано на стороне сервера');
    } catch (err) {
        console.log(`Не удалось выполнить KILL ${id}: ${err.message}`);
        console.log('Выдайте входу student право ALTER ANY CONNECTION (см. setup.sql)');
    }
    await admin.end();

    await sleep(500);
    try {
        await tx.query('SELECT 1 AS ok');
        console.log('Запрос на разорванном соединении неожиданно выполнился');
    } catch (err) {
        handleError(err);
    }
    if (recreation) {
        await recreation;
    } else {
        console.log('Ошибок пула не зафиксировано');
    }
    await tx.release().catch(() => {});
    await pool.end();
}

function makeRow(i) {
    return [
        `Студент ${i}`,
        `student${i}@example.com`,
        CITIES[i % CITIES.length],
        (i % 300) / 100 + 2,
        PAYLOAD_TEXT.slice(0, 220 + (i % 40)),
    ];
}

async function prepareBigData(pool) {
    await pool.query(`
        IF OBJECT_ID(N'dbo.big_data', N'U') IS NULL
        CREATE TABLE dbo.big_data (
            id INT IDENTITY(1,1) PRIMARY KEY,
            name NVARCHAR(100) NOT NULL,
            email NVARCHAR(100) NOT NULL,
            city NVARCHAR(50) NOT NULL,
            score DECIMAL(5,2) NOT NULL,
            payload NVARCHAR(300) NOT NULL
        )
    `);
    const { rows: [row] } = await pool.query('SELECT COUNT(*) AS total FROM big_data');
    if (Number(row.total) === BIG_ROWS) {
        console.log(`Таблица big_data уже содержит ${BIG_ROWS} записей`);
        return;
    }
    await pool.query('TRUNCATE TABLE big_data');
    console.log(`Генерация ${BIG_ROWS} записей в таблицу big_data...`);
    const started = Date.now();
    for (let start = 0; start < BIG_ROWS; start += BATCH_ROWS) {

        const table = new sql.Table('big_data');
        table.create = false;
        table.columns.add('name', sql.NVarChar(100), { nullable: false });
        table.columns.add('email', sql.NVarChar(100), { nullable: false });
        table.columns.add('city', sql.NVarChar(50), { nullable: false });
        table.columns.add('score', sql.Decimal(5, 2), { nullable: false });
        table.columns.add('payload', sql.NVarChar(300), { nullable: false });
        for (let i = start; i < Math.min(start + BATCH_ROWS, BIG_ROWS); i++) table.rows.add(...makeRow(i));
        await pool.pool.request().bulk(table);
    }
    console.log(`✔ Записи созданы за ${seconds(Date.now() - started)} сек`);
}

function runChild(kind) {
    return new Promise((resolve) => {
        const child = fork(__filename, [`child-${kind}`], {
            execArgv: [`--max-old-space-size=${HEAP_LIMIT_MB}`],
            stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
        });
        let stderr = '';
        let result = null;
        child.stderr.on('data', (chunk) => {
            stderr += chunk;
        });
        child.on('message', (message) => {
            if (message.type === 'progress') {
                console.log(`[STREAM] Получено: ${message.count} (${message.percent}%)`);
            } else if (message.type === 'done') {
                result = message;
            }
        });
        child.on('close', (code, signal) => resolve({ result, code, signal, stderr }));
    });
}

function reportFailure(run) {
    if (run.stderr.includes('heap out of memory')) {
        console.log('✖ Ошибка: JavaScript heap out of memory');
        console.log(`Для выборки целиком не хватило лимита кучи ${HEAP_LIMIT_MB} МБ`);
        return;
    }
    console.log(`✖ Дочерний процесс завершился с кодом ${run.code}${run.signal ? ` (${run.signal})` : ''}`);
    const firstLine = run.stderr.split('\n').find((line) => line.trim() !== '');
    if (firstLine) console.log(`  ${firstLine.trim()}`);
}

async function memoryComparison() {
    title('Потоковый запрос');
    console.log(`Чтение ${BIG_ROWS} записей через .stream() (лимит кучи процесса: ${HEAP_LIMIT_MB} МБ)...`);
    const streamRun = await runChild('stream');
    if (streamRun.result) {
        console.log(`✔ Обработано за ${seconds(streamRun.result.ms)} сек`);
        console.log(`Пик памяти: ${streamRun.result.peakMb} МБ`);
    } else {
        reportFailure(streamRun);
    }

    title('Сравнение: SELECT целиком');
    console.log(`Чтение ${BIG_ROWS} записей одним запросом (тот же лимит кучи: ${HEAP_LIMIT_MB} МБ)...`);
    const fullRun = await runChild('full');
    if (fullRun.result) {
        console.log(`Получено ${fullRun.result.rows} записей за ${seconds(fullRun.result.ms)} сек`);
        console.log(`Пик памяти: ${fullRun.result.peakMb} МБ`);
        if (streamRun.result) {
            console.log(`Целиком занимает в ${(fullRun.result.peakMb / Math.max(1, streamRun.result.peakMb)).toFixed(1)} раза больше памяти, чем .stream()`);
        }
    } else {
        reportFailure(fullRun);
    }
}

async function childMain(kind) {
    const pool = await createPool({ poolLimit: 1 });
    let peak = 0;
    let count = 0;
    const marks = [10, 50, 100];
    const sample = () => {
        const used = process.memoryUsage().heapUsed;
        if (used > peak) peak = used;
    };
    const timer = setInterval(sample, 20);
    const started = Date.now();

    if (kind === 'stream') {
        await new Promise((resolve, reject) => {
            const request = pool.pool.request();
            request.stream = true;

            request.on('row', () => {
                count++;
                if (count % 1000 === 0) sample();
                const percent = Math.floor((count / BIG_ROWS) * 100);
                if (marks.length > 0 && percent >= marks[0]) {
                    process.send({ type: 'progress', count, percent: marks.shift() });
                }
            });
            request.on('error', reject);
            request.on('done', resolve);
            request.query('SELECT * FROM big_data');
        });
    } else {
        const { rows } = await pool.query('SELECT * FROM big_data');
        count = rows.length;
        sample();
    }

    clearInterval(timer);
    sample();
    const message = { type: 'done', rows: count, ms: Date.now() - started, peakMb: Math.round(peak / 1024 / 1024) };
    process.send(message, async () => {
        await pool.end();
        process.exit(0);
    });
}

async function insertAll(tx, rows) {
    for (const [index, row] of rows.entries()) {
        try {
            await tx.query('INSERT INTO demo_accounts (id, owner, balance) VALUES (?, ?, ?)', row);
            console.log(`✔ INSERT ${index + 1} выполнен`);
        } catch (err) {
            console.log(`✖ INSERT ${index + 1} не выполнен (${errorCode(err) === 'ER_DUP_ENTRY' ? 'дубликат' : errorCode(err)})`);
            throw err;
        }
    }
}

async function runTransaction(pool, label, rows) {
    console.log(`\nТранзакция: ${label}`);
    console.log('Начало транзакции');
    const tx = await pool.beginTransaction();
    try {
        await insertAll(tx, rows);
        await tx.commit();
        console.log('✔ Commit выполнен');
    } catch (err) {
        await tx.rollback().catch(() => {});
        console.log('Rollback выполнен');
    } finally {
        await tx.release();
        console.log('Соединение возвращено в пул');
    }
    const { rows: [count] } = await pool.query('SELECT COUNT(*) AS total FROM demo_accounts');
    console.log(`Записей в таблице demo_accounts: ${count.total}`);
}

async function transactions(pool) {
    title('Транзакция');
    await pool.query("IF OBJECT_ID(N'dbo.demo_accounts', N'U') IS NOT NULL DROP TABLE dbo.demo_accounts");
    await pool.query('CREATE TABLE demo_accounts (id INT PRIMARY KEY, owner NVARCHAR(50) NOT NULL, balance DECIMAL(10,2) NOT NULL)');
    try {
        await runTransaction(pool, 'успешная (2 INSERT)', [[1, 'Иван', 100], [2, 'Мария', 200]]);
        await runTransaction(pool, 'с откатом (третий INSERT повторяет id=3)', [[3, 'Петр', 300], [4, 'Анна', 400], [3, 'Дубликат', 500]]);
        const { rows } = await pool.query('SELECT id, owner FROM demo_accounts ORDER BY id');
        const names = rows.map((row) => row.owner).join(', ');
        console.log(`\nПроверка после отката: ${rows.length} ${plural(rows.length, 'запись', 'записи', 'записей')} (${names}), Петр и Анна не добавлены`);
    } finally {
        await pool.query("IF OBJECT_ID(N'dbo.demo_accounts', N'U') IS NOT NULL DROP TABLE dbo.demo_accounts");
    }
}

async function main() {
    printAuthor();
    let pool;
    try {
        pool = await createPool();
        await demoErrors(pool);
        await poolErrors();
        title('Подготовка данных для потокового запроса');
        await prepareBigData(pool);
        await memoryComparison();
        await transactions(pool);
    } catch (err) {
        console.error(`✖ Ошибка [${errorCode(err)}]: ${err.message}`);
        process.exitCode = 1;
    } finally {
        if (pool) await pool.end();
    }
}

const mode = process.argv[2];
if (mode === 'child-stream' || mode === 'child-full') {
    childMain(mode.replace('child-', '')).catch((err) => {
        console.error(err.stack || err.message);
        process.exit(1);
    });
} else {
    main();
}
