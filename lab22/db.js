const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const { toMssqlConfig, connect, normalizeCode } = require('./sqlserver');

const GROUP = 'ББМО-01-23';

const config = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 1433,
    instance: process.env.DB_INSTANCE || '',
    user: process.env.DB_USER || 'student',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bbmo_01_23',
    encrypt: process.env.DB_ENCRYPT === 'true',
};

const poolLimit = Number(process.env.DB_POOL_LIMIT) || 10;

const HINTS = {
    ECONNREFUSED: 'Сервер недоступен',
    ETIMEDOUT: 'Превышено время ожидания',
    ENOTFOUND: 'Хост не найден',
    ESOCKET: 'Ошибка сетевого соединения',
    PROTOCOL_CONNECTION_LOST: 'Соединение с сервером потеряно',
    ER_ACCESS_DENIED_ERROR: 'Неверный логин или пароль',
    ER_BAD_DB_ERROR: 'База данных не существует или недоступна',
    ER_PARSE_ERROR: 'Синтаксическая ошибка SQL',
    ER_DUP_ENTRY: 'Дублирование уникального ключа',
    ER_BAD_NULL_ERROR: 'NULL в столбце NOT NULL',
    ER_NO_REFERENCED_ROW_2: 'Нарушение внешнего ключа',
    ER_ROW_IS_REFERENCED_2: 'Запись используется в других таблицах',
    ER_NO_SUCH_TABLE: 'Таблица не существует',
};

const CATEGORIES = {
    ECONNREFUSED: 'Сетевые',
    ETIMEDOUT: 'Сетевые',
    ENOTFOUND: 'Сетевые',
    ESOCKET: 'Сетевые',
    PROTOCOL_CONNECTION_LOST: 'Сетевые',
    ER_ACCESS_DENIED_ERROR: 'Аутентификация',
    ER_BAD_DB_ERROR: 'Аутентификация',
    ER_PARSE_ERROR: 'Синтаксис',
    ER_DUP_ENTRY: 'Конфликты',
    ER_BAD_NULL_ERROR: 'Ограничения',
    ER_NO_REFERENCED_ROW_2: 'Ограничения',
    ER_ROW_IS_REFERENCED_2: 'Ограничения',
    ER_NO_SUCH_TABLE: 'Прочие',
};

const errorCode = normalizeCode;
const hint = (code) => HINTS[code] || 'Неизвестная ошибка';
const category = (code) => CATEGORIES[code] || 'Прочие';

const createConnection = (overrides = {}) => {
    const { onError, ...settings } = overrides;
    return connect(toMssqlConfig({ ...config, poolLimit: 1, ...settings }), { onError });
};

const createPool = (overrides = {}) => {
    const { onError, ...settings } = overrides;
    return connect(toMssqlConfig({ ...config, poolLimit, ...settings }), { onError });
};

const title = (text) => console.log(`\n${text}`);
const plural = (n, one, few, many) => {
    const last = n % 10;
    const last2 = n % 100;
    if (last === 1 && last2 !== 11) return one;
    if (last >= 2 && last <= 4 && (last2 < 12 || last2 > 14)) return few;
    return many;
};

module.exports = {
    GROUP,
    config,
    poolLimit,
    createConnection,
    createPool,
    errorCode,
    hint,
    category,
    title,
    plural,
};
