const fs = require('fs');
const path = require('path');

const DIRECTORY = path.join(__dirname, '..', 'migrations');

function listMigrations() {
    return fs.readdirSync(DIRECTORY)
        .filter((file) => /^\d+_.+\.sql$/.test(file) && !file.endsWith('.down.sql'))
        .sort();
}

const baseName = (file) => file.replace(/\.sql$/, '');

function splitBatches(text) {
    return text
        .split(/^[ \t]*GO[ \t]*\r?$/gim)
        .map((batch) => batch.trim())
        .filter((batch) => batch !== '');
}

function readBatches(file) {
    return splitBatches(fs.readFileSync(path.join(DIRECTORY, file), 'utf8'));
}

async function ensureTable(connection) {
    await connection.query(`
        IF OBJECT_ID(N'dbo.migrations', N'U') IS NULL
        CREATE TABLE dbo.migrations (
            id INT IDENTITY(1,1) PRIMARY KEY,
            name NVARCHAR(255) NOT NULL UNIQUE,
            applied_at DATETIME2(0) NOT NULL DEFAULT SYSDATETIME()
        )
    `);
}

async function appliedNames(connection) {
    const { rows } = await connection.query('SELECT name FROM migrations ORDER BY id');
    return rows.map((row) => row.name);
}

async function status(connection) {
    await ensureTable(connection);
    const applied = new Set(await appliedNames(connection));
    return listMigrations().map((file) => ({ name: baseName(file), applied: applied.has(baseName(file)) }));
}

async function up(connection, log = () => {}) {
    await ensureTable(connection);
    const applied = new Set(await appliedNames(connection));
    const done = [];
    for (const file of listMigrations()) {
        const name = baseName(file);
        if (applied.has(name)) continue;
        const batches = readBatches(file);

        await connection.transaction(async (tx) => {
            for (const batch of batches) await tx.query(batch);
            await tx.query('INSERT INTO migrations (name) VALUES (?)', [name]);
        });
        log(`Применена миграция: ${name}`);
        done.push(name);
    }
    return done;
}

async function rollback(connection, log = () => {}) {
    await ensureTable(connection);
    const applied = await appliedNames(connection);
    if (applied.length === 0) return null;
    const name = applied[applied.length - 1];
    const downFile = `${name}.down.sql`;
    if (!fs.existsSync(path.join(DIRECTORY, downFile))) {
        throw new Error(`Нет файла отката: ${downFile}`);
    }
    const batches = readBatches(downFile);
    await connection.transaction(async (tx) => {
        for (const batch of batches) await tx.query(batch);
        await tx.query('DELETE FROM migrations WHERE name = ?', [name]);
    });
    log(`Откатана миграция: ${name}`);
    return name;
}

module.exports = { listMigrations, splitBatches, status, up, rollback };
