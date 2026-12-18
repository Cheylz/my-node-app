const config = require('./config');
const { printAuthor } = require('../lib/author');
const { createPool, createMigrationConnection } = require('./config/database');
const migrator = require('./lib/migrator');
const { createApp } = require('./app');
const { info, error } = require('./lib/logger');
const { normalizeCode } = require('../sqlserver');

async function applyMigrations() {
    const connection = await createMigrationConnection();
    try {
        const done = await migrator.up(connection, info);
        const all = await migrator.status(connection);
        const suffix = done.length === 0 ? ` (новых нет, всего в БД: ${all.length})` : '';
        info(`Миграции применены: ${done.length}${suffix}`);
    } finally {
        await connection.end();
    }
}

async function main() {
    printAuthor();
    let pool;
    try {
        pool = await createPool();
        info(`Пул SQL Server создан (лимит: ${config.db.poolLimit})`);
        await pool.query('SELECT 1 AS ok');
        await applyMigrations();
    } catch (err) {
        error(`Не удалось подготовить базу данных: [${normalizeCode(err)}] ${err.message}`);
        if (pool) await pool.end().catch(() => {});
        process.exit(1);
    }

    const app = createApp(pool);
    const server = app.listen(config.port, () => {
        info(`Koa-сервер запущен на порту ${config.port}`);
        info(`Группа: ${config.group}`);
    });

    let stopping = false;
    const stop = (signal) => {
        if (stopping) return;
        stopping = true;
        info(`Получен ${signal}, завершаю работу...`);
        server.close(async () => {
            await pool.end().catch(() => {});
            info('Сервер остановлен, пул закрыт');
            process.exit(0);
        });
        setTimeout(() => process.exit(1), 5000).unref();
    };
    process.on('SIGINT', () => stop('SIGINT'));
    process.on('SIGTERM', () => stop('SIGTERM'));
}

main();
