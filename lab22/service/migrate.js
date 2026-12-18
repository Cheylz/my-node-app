const { createMigrationConnection } = require('./config/database');
const { printAuthor } = require('../lib/author');
const migrator = require('./lib/migrator');
const { info, error } = require('./lib/logger');
const { normalizeCode } = require('../sqlserver');

async function main() {
    printAuthor();
    const command = process.argv[2] || 'up';
    const connection = await createMigrationConnection();
    try {
        if (command === 'rollback') {
            const name = await migrator.rollback(connection, info);
            if (name === null) info('Нет применённых миграций для отката');
        } else if (command === 'status') {
            const list = await migrator.status(connection);
            list.forEach((item) => console.log(`${item.applied ? 'применена' : 'ожидает'}  ${item.name}`));
        } else if (command === 'up') {
            const done = await migrator.up(connection, info);
            info(`Миграции применены: ${done.length}`);
        } else {
            error(`Неизвестная команда: ${command}. Доступно: up, rollback, status`);
            process.exitCode = 1;
        }
    } finally {
        await connection.end();
    }
}

main().catch((err) => {
    error(`Миграции: [${normalizeCode(err)}] ${err.message}`);
    process.exit(1);
});
