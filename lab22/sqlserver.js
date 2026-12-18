const sql = require('mssql');

function toMssqlConfig({
    host = 'localhost',
    port = 1433,
    instance = '',
    user,
    password,
    database,
    poolLimit = 10,
    encrypt = false,
    connectionTimeout = 5000,
}) {
    const config = {
        server: host,
        user,
        password,
        database,
        connectionTimeout,
        requestTimeout: 60000,
        pool: { max: poolLimit, min: 0, idleTimeoutMillis: 30000 },
        options: {
            encrypt,
            trustServerCertificate: true,
            enableArithAbort: true,
        },
    };

    if (instance) config.options.instanceName = instance;
    else config.port = port;
    return config;
}

function replacePlaceholders(text, replacer) {
    let out = '';
    let count = 0;
    let i = 0;
    while (i < text.length) {
        const ch = text[i];
        if (ch === "'") {
            let j = i + 1;
            while (j < text.length) {
                if (text[j] === "'") {
                    if (text[j + 1] === "'") {
                        j += 2;
                        continue;
                    }
                    break;
                }
                j++;
            }
            out += text.slice(i, j + 1);
            i = j + 1;
        } else if (ch === '[') {
            const j = text.indexOf(']', i);
            const end = j === -1 ? text.length : j + 1;
            out += text.slice(i, end);
            i = end;
        } else if (ch === '-' && text[i + 1] === '-') {
            const j = text.indexOf('\n', i);
            const end = j === -1 ? text.length : j;
            out += text.slice(i, end);
            i = end;
        } else if (ch === '?') {
            out += replacer(count++);
            i++;
        } else {
            out += ch;
            i++;
        }
    }
    return { text: out, count };
}

function toNamed(text, params) {
    const { text: named, count } = replacePlaceholders(text, (index) => `@p${index}`);
    if (count !== params.length) {
        throw new Error(`Число плейсхолдеров (${count}) не совпадает с числом параметров (${params.length})`);
    }
    return named;
}

function literal(value) {
    if (value === null || value === undefined) return 'NULL';
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
    if (typeof value === 'boolean') return value ? '1' : '0';
    if (value instanceof Date) return `'${value.toISOString()}'`;
    return `N'${String(value).replace(/'/g, "''")}'`;
}

function format(text, params = []) {
    return replacePlaceholders(text, (index) => literal(params[index])).text;
}

function normalize(result) {
    const rowsAffected = (result.rowsAffected || []).reduce((sum, n) => sum + n, 0);
    return {
        rows: result.recordset || [],
        recordsets: result.recordsets || [],
        rowsAffected,
        affectedRows: rowsAffected,
    };
}

class Queryable {
    async query(text, params = []) {
        const request = this._request();
        const prepared = params.length > 0 ? toNamed(text, params) : text;
        params.forEach((value, index) => request.input(`p${index}`, value));
        return normalize(await request.query(prepared));
    }

    execute(text, params) {
        return this.query(text, params);
    }
}

class TransactionScope extends Queryable {
    constructor(transaction) {
        super();
        this.transaction = transaction;
        this.finished = false;
    }

    _request() {
        return this.transaction.request();
    }

    async commit() {
        try {
            await this.transaction.commit();
        } finally {
            this.finished = true;
        }
    }

    async rollback() {
        try {
            await this.transaction.rollback();
        } finally {
            this.finished = true;
        }
    }

    async release() {
        if (!this.finished) await this.rollback().catch(() => {});
    }
}

class Database extends Queryable {
    constructor(pool) {
        super();
        this.pool = pool;
    }

    _request() {
        return this.pool.request();
    }

    async beginTransaction() {
        const transaction = new sql.Transaction(this.pool);
        await transaction.begin();
        return new TransactionScope(transaction);
    }

    async transaction(work) {
        const tx = await this.beginTransaction();
        try {
            const result = await work(tx);
            await tx.commit();
            return result;
        } catch (err) {
            await tx.rollback().catch(() => {});
            throw err;
        } finally {
            await tx.release();
        }
    }

    async end() {
        await this.pool.close();
    }

    close() {
        return this.end();
    }
}

async function connect(config, { onError } = {}) {
    const pool = new sql.ConnectionPool(config);
    pool.on('error', onError || (() => {}));
    await pool.connect();
    return new Database(pool);
}

function sqlNumber(err) {
    if (!err) return undefined;
    if (typeof err.number === 'number') return err.number;
    const original = err.originalError;
    if (original) {
        if (typeof original.number === 'number') return original.number;
        if (original.info && typeof original.info.number === 'number') return original.info.number;
    }
    return undefined;
}

function normalizeCode(err) {
    if (!err) return 'UNKNOWN';
    const number = sqlNumber(err);
    const message = String(err.message || '');
    const code = err.code || (err.originalError && err.originalError.code) || '';

    if (number === 18456 || /Login failed for user/i.test(message)) return 'ER_ACCESS_DENIED_ERROR';
    if (number === 4060 || /Cannot open database/i.test(message)) return 'ER_BAD_DB_ERROR';
    if ([102, 105, 156, 170].includes(number)) return 'ER_PARSE_ERROR';
    if (number === 2627 || number === 2601) return 'ER_DUP_ENTRY';
    if (number === 515) return 'ER_BAD_NULL_ERROR';
    if (number === 547) {
        return /DELETE statement/i.test(message) ? 'ER_ROW_IS_REFERENCED_2' : 'ER_NO_REFERENCED_ROW_2';
    }
    if (number === 8152 || number === 2628) return 'ER_DATA_TOO_LONG';
    if (number === 208) return 'ER_NO_SUCH_TABLE';

    if (code === 'ETIMEOUT' || /ETIMEDOUT/i.test(message)) return 'ETIMEDOUT';
    if (code === 'ECONNCLOSED' || code === 'EINVALIDSTATE' || /ECONNRESET|EPIPE|Connection lost|Connection closed|Connection is closed|socket hang up/i.test(message)) {
        return 'PROTOCOL_CONNECTION_LOST';
    }
    if (/ENOTFOUND|getaddrinfo/i.test(message)) return 'ENOTFOUND';
    if (/ECONNREFUSED|Failed to connect|Could not connect/i.test(message)) return 'ECONNREFUSED';
    if (code === 'ESOCKET') return 'ESOCKET';

    if (code) return code;
    if (number !== undefined) return `MSSQL_${number}`;
    return 'UNKNOWN';
}

module.exports = {
    sql,
    Database,
    TransactionScope,
    toMssqlConfig,
    connect,
    format,
    toNamed,
    sqlNumber,
    normalizeCode,
};
