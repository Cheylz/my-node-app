const { config, poolLimit, createConnection, createPool, errorCode, hint, title } = require('./db');
const { printAuthor } = require('./lib/author');

const INFO_SQL = `
    SELECT CAST(SERVERPROPERTY('ProductVersion') AS NVARCHAR(50)) AS version,
           CAST(SERVERPROPERTY('Edition') AS NVARCHAR(100)) AS edition,
           DB_NAME() AS db,
           SUSER_SNAME() AS [user]`;

function printInfo(info) {
    console.log(`Версия SQL Server: ${info.version} (${info.edition})`);
    console.log(`Текущая БД: ${info.db}`);
    console.log(`Пользователь: ${info.user}`);
}

async function singleConnection() {
    title('Одиночное соединение');
    const connection = await createConnection();
    try {
        console.log('✔ Подключение установлено');
        const { rows: [info] } = await connection.query(INFO_SQL);
        printInfo(info);
    } finally {
        await connection.end();
        console.log('✖ Соединение закрыто');
    }
}

async function poolConnection() {
    title('Пул соединений');
    const pool = await createPool();
    try {
        console.log(`✔ Пул создан (лимит: ${poolLimit})`);
        const { rows: [info] } = await pool.query(INFO_SQL);
        printInfo(info);

        await Promise.all(Array.from({ length: poolLimit }, () => pool.query("WAITFOR DELAY '00:00:00.300'; SELECT 1 AS ok")));
        console.log(`Соединений в пуле: ${pool.pool.size}`);

        await pool.query('SELECT 1 AS ok');
        console.log('Соединение возвращено в пул автоматически, пул остаётся открытым');
        console.log('✔ Пул готов к работе');
    } finally {
        await pool.end();
    }
}

async function tryConnect(label, overrides) {
    try {
        const connection = await createConnection(overrides);
        await connection.end();
        console.log(`Подключение удалось (${label}), ошибки нет`);
    } catch (err) {
        const code = errorCode(err);
        console.log(`✖ [${code}] ${hint(code)} (${label})`);
        console.log(`  ${err.message}`);
    }
}

async function connectionErrors() {
    title('Проверка обработки ошибок подключения');
    await tryConnect('неверный пароль', { password: 'wrong-password' });
    await tryConnect('порт 9999 не слушается', { host: '127.0.0.1', port: 9999, instance: '' });
}

async function main() {
    printAuthor();
    const target = config.instance ? `${config.host}\\${config.instance}` : `${config.host}:${config.port}`;
    console.log(`Параметры подключения: ${config.user}@${target}/${config.database}`);
    try {
        await singleConnection();
        await poolConnection();
    } catch (err) {
        const code = errorCode(err);
        console.error(`✖ Ошибка подключения [${code}]: ${hint(code)}`);
        console.error(`  ${err.message}`);
        process.exitCode = 1;
        return;
    }
    await connectionErrors();
}

main();
