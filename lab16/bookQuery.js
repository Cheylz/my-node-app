
const { HttpError } = require('./errors');

const SORT_FIELDS = ['id', 'title', 'author', 'year', 'genre'];

function intParam(value, name, min, max, def) {
    if (value === undefined || value === '') return def;
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || (max !== undefined && n > max)) {
        throw new HttpError(400, `Параметр "${name}" должен быть целым числом от ${min}${max !== undefined ? ' до ' + max : ''}`);
    }
    return n;
}

const has = (text, needle) => String(text).toLowerCase().includes(String(needle).toLowerCase());

function queryBooks(all, query) {
    const limit = intParam(query.limit, 'limit', 1, 100, 10);
    const page = intParam(query.page, 'page', 1, undefined, 1);
    const year = intParam(query.year, 'year', 0, 3000, undefined);
    const yearFrom = intParam(query.yearFrom, 'yearFrom', 0, 3000, undefined);
    const yearTo = intParam(query.yearTo, 'yearTo', 0, 3000, undefined);
    if (yearFrom !== undefined && yearTo !== undefined && yearFrom > yearTo) {
        throw new HttpError(400, 'yearFrom не может быть больше yearTo');
    }

    let result = all.slice();

    if (query.author) result = result.filter(b => has(b.author, query.author));
    if (query.genre) result = result.filter(b => String(b.genre).toLowerCase() === String(query.genre).toLowerCase());
    if (year !== undefined) result = result.filter(b => b.year === year);
    if (yearFrom !== undefined) result = result.filter(b => b.year >= yearFrom);
    if (yearTo !== undefined) result = result.filter(b => b.year <= yearTo);
    if (query.available === 'true') result = result.filter(b => b.available);
    if (query.available === 'false') result = result.filter(b => !b.available);
    if (query.search) result = result.filter(b => has(b.title, query.search) || has(b.author, query.search));

    if (query.sort) {                                       
        const sort = String(query.sort);
        const desc = sort.startsWith('-');
        const field = desc ? sort.slice(1) : sort;
        if (!SORT_FIELDS.includes(field)) {
            throw new HttpError(400, `Сортировка возможна по полям: ${SORT_FIELDS.join(', ')}`);
        }
        result.sort((a, b) => {
            const cmp = typeof a[field] === 'string' ? a[field].localeCompare(b[field], 'ru') : a[field] - b[field];
            return (desc ? -cmp : cmp) || a.id - b.id;
        });
    }

    const total = result.length;                            
    const start = (page - 1) * limit;
    return { total, page, limit, totalPages: Math.ceil(total / limit), data: result.slice(start, start + limit) };
}

module.exports = { queryBooks, SORT_FIELDS };
