const { error: logError } = require('../lib/logger');
const { normalizeCode } = require('../../sqlserver');

const SQL_ERRORS = {
    ER_DUP_ENTRY: { status: 409, message: 'Запись с такими данными уже существует' },
    ER_NO_REFERENCED_ROW_2: { status: 400, message: 'Связанная запись не найдена (нарушение внешнего ключа)' },
    ER_ROW_IS_REFERENCED_2: { status: 409, message: 'Запись используется в других таблицах' },
    ER_BAD_NULL_ERROR: { status: 400, message: 'Обязательное поле не заполнено' },
    ER_DATA_TOO_LONG: { status: 400, message: 'Значение слишком длинное' },
    ECONNREFUSED: { status: 503, message: 'База данных недоступна' },
    ETIMEDOUT: { status: 503, message: 'База данных не отвечает' },
    PROTOCOL_CONNECTION_LOST: { status: 503, message: 'Соединение с базой данных потеряно' },
    ESOCKET: { status: 503, message: 'Ошибка сетевого соединения с базой данных' },
    ER_ACCESS_DENIED_ERROR: { status: 503, message: 'База данных отклонила вход приложения' },
    ER_BAD_DB_ERROR: { status: 503, message: 'База данных недоступна' },
};

function describeError(err) {
    const sqlCode = err.status ? null : normalizeCode(err);
    const mapped = sqlCode ? SQL_ERRORS[sqlCode] : null;
    if (mapped) return { ...mapped, code: sqlCode };
    if (err.status) {
        return { status: err.status, message: err.expose === false ? 'Ошибка запроса' : err.message, code: err.name };
    }
    return { status: 500, message: 'Внутренняя ошибка сервера', code: 'INTERNAL_ERROR' };
}

module.exports = async function errorHandler(ctx, next) {
    try {
        await next();
        if (ctx.status === 404 && ctx.body === undefined) {
            ctx.status = 404;
            ctx.body = { error: 'Маршрут не найден', code: 'NOT_FOUND', status: 404 };
        }
    } catch (err) {
        const { status, message, code } = describeError(err);
        if (status >= 500) logError(`${ctx.method} ${ctx.originalUrl}: [${normalizeCode(err)}] ${err.message}`);
        ctx.status = status;
        ctx.body = { error: message, code, status };
        if (err.details) ctx.body.details = err.details;
        if (err.transaction) ctx.body.transaction = err.transaction;
    }
};

module.exports.describeError = describeError;
