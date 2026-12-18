const { format } = require('../../sqlserver');

const oneLine = (sql) => sql.replace(/\s+/g, ' ').trim();

function describe(sql, params) {
    try {
        return oneLine(params && params.length > 0 ? format(sql, params) : sql);
    } catch (err) {
        return oneLine(sql);
    }
}

function createDb(pool, { log, metrics }) {
    async function timed(label, run) {
        const started = process.hrtime.bigint();
        let failed = false;
        try {
            return await run();
        } catch (err) {
            failed = true;
            metrics.recordError();
            throw err;
        } finally {
            const ms = Number(process.hrtime.bigint() - started) / 1e6;
            metrics.recordQuery(ms);
            log(`${label} (${ms.toFixed(1)}ms${failed ? ', ошибка' : ''})`);
        }
    }

    const wrap = (target) => {
        const run = (sql, params) => timed(describe(sql, params), () => target.query(sql, params));
        return { query: run, execute: run };
    };

    return {
        ...wrap(pool),

        async transaction(work) {
            log('BEGIN TRANSACTION');
            const tx = await pool.beginTransaction();
            try {
                const result = await work(wrap(tx));
                await tx.commit();
                log('COMMIT');
                return result;
            } catch (err) {
                try {
                    await tx.rollback();
                    log('ROLLBACK');
                } catch (rollbackError) {
                    log(`ROLLBACK не выполнен: ${rollbackError.message}`);
                }
                throw err;
            } finally {
                await tx.release();
            }
        },
    };
}

module.exports = { createDb };
