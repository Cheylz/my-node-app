
const path = require('path');
const express = require('express');
const compression = require('compression');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const swaggerUi = require('swagger-ui-express');

const { HttpError } = require('./errors');
const { logger, createRateLimiter, notFound, errorHandler, cache, clearCache, logOperation } = require('./middleware');
const { generateBooks, createRandom, seedFromGroup, makeIsbn13, normalizeIsbn } = require('./booksGenerator');
const { queryBooks } = require('./bookQuery');
const { parseCsv, toCsv } = require('./csv');
const { bookSchema, registerSchema, loginSchema, reviewSchema, roleSchema, validate, validateValue } = require('./validation');
const openapi = require('./openapi');

const PORT = 3000;
const GROUP = 'ББМО-01-23';
const JWT_SECRET = process.env.JWT_SECRET || 'lab16-dev-secret-change-me';
const LOG_FILE = path.join(__dirname, 'operations.log');
const CACHE_TTL = 5 * 60 * 1000;                                  

let books = generateBooks(GROUP, 100);
let nextBookId = books.length + 1;

let users = [
    { id: 1, email: 'admin@example.com', name: 'Администратор', role: 'admin', passwordHash: bcrypt.hashSync('admin123', 10) },
    { id: 2, email: 'user@example.com', name: 'Читатель', role: 'user', passwordHash: bcrypt.hashSync('user123', 10) },
];
let nextUserId = 3;

let reviews = [];
let nextReviewId = 1;
(function seedReviews() {
    const rnd = createRandom(seedFromGroup(GROUP) ^ 0xABCDEF);
    const readers = ['Анна', 'Игорь', 'Мария', 'Сергей', 'Ольга', 'Павел'];
    const comments = ['Отличная книга', 'Читается на одном дыхании', 'Неплохо, но затянуто', 'Рекомендую', 'Перечитываю уже второй раз'];
    for (const book of books.slice(0, 30)) {
        const count = 1 + Math.floor(rnd() * 2);
        for (let i = 0; i < count; i++) {
            reviews.push({
                id: nextReviewId++, bookId: book.id, userId: null, userName: readers[Math.floor(rnd() * readers.length)],
                rating: 3 + Math.floor(rnd() * 3), comment: comments[Math.floor(rnd() * comments.length)],
                createdAt: new Date().toISOString(),
            });
        }
    }
})();

const publicUser = ({ passwordHash, ...rest }) => rest;
const sameBook = (a, b) => a.title.trim().toLowerCase() === b.title.trim().toLowerCase() &&
    a.author.trim().toLowerCase() === b.author.trim().toLowerCase();

function findBook(req) {
    const book = books.find(b => b.id === Number(req.params.id));
    if (!book) throw new HttpError(404, 'Книга не найдена');
    return book;
}

const reviewsOf = bookId => reviews.filter(r => r.bookId === bookId);
const averageRating = list => (list.length ? Math.round((list.reduce((s, r) => s + r.rating, 0) / list.length) * 10) / 10 : null);

function setCopies(book, total) {
    const borrowed = book.copiesTotal - book.copiesAvailable;        // сколько сейчас на руках
    book.copiesTotal = total;
    book.copiesAvailable = Math.max(0, total - borrowed);
    book.available = book.copiesAvailable > 0;
}

function checkDuplicates(candidate, exceptId) {
    const other = books.find(b => b.id !== exceptId && sameBook(b, candidate));
    if (other) throw new HttpError(409, 'Книга с таким названием и автором уже существует');
    if (candidate.isbn && books.some(b => b.id !== exceptId && b.isbn === candidate.isbn)) {
        throw new HttpError(409, 'Книга с таким ISBN уже существует');
    }
}

function uniqueIsbn() {
    const rnd = Math.random;
    let isbn;
    do { isbn = makeIsbn13(rnd); } while (books.some(b => b.isbn === isbn));
    return isbn;
}

function authenticate(req, res, next) {
    const header = req.get('Authorization') || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
        return next(new HttpError(401, 'Требуется заголовок Authorization: Bearer <токен>'));
    }
    try {
        req.user = jwt.verify(token, JWT_SECRET);                     // { id, email, name, role }
        next();
    } catch (err) {
        next(new HttpError(401, err.name === 'TokenExpiredError' ? 'Срок действия токена истёк' : 'Недействительный токен'));
    }
}

const requireRole = (...roles) => (req, res, next) =>
    roles.includes(req.user.role) ? next() : next(new HttpError(403, 'Недостаточно прав'));

const app = express();
app.use(logger);
app.use(compression());
app.use(createRateLimiter({ limit: 100 }));
app.use(express.json());

// Документация Swagger: http://localhost:3000/api-docs
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapi));

app.get('/', (req, res) => {
    res.json({ message: 'Library API', docs: '/api-docs', auth: ['/auth/register', '/auth/login'] });
});

const authRouter = express.Router();

authRouter.post('/register', validate(registerSchema), (req, res) => {
    const { email, password, name } = req.body;
    if (users.some(u => u.email === email)) throw new HttpError(409, 'Пользователь с таким email уже зарегистрирован');
    const user = { id: nextUserId++, email, name, role: 'user', passwordHash: bcrypt.hashSync(password, 10) };
    users.push(user);
    res.status(201).json({ message: 'Регистрация прошла успешно', user: publicUser(user) });
});

authRouter.post('/login', validate(loginSchema), (req, res) => {
    const { email, password } = req.body;
    const user = users.find(u => u.email === email);
    if (!user || !bcrypt.compareSync(password, user.passwordHash)) throw new HttpError(401, 'Неверный email или пароль');
    const token = jwt.sign({ id: user.id, email: user.email, name: user.name, role: user.role }, JWT_SECRET, { expiresIn: '1h' });
    res.json({ token, expiresIn: '1h', user: publicUser(user) });
});

app.use('/auth', authRouter);

//  /api/admin (только администраторы)
const adminRouter = express.Router();

adminRouter.get('/users', (req, res) => {
    res.json(users.map(publicUser));
});

adminRouter.put('/users/:id/role', validate(roleSchema), (req, res) => {
    const user = users.find(u => u.id === Number(req.params.id));
    if (!user) throw new HttpError(404, 'Пользователь не найден');
    user.role = req.body.role;
    res.json({ message: 'Роль обновлена', user: publicUser(user) });
});

app.use('/api/admin', authenticate, requireRole('admin'), adminRouter);

// /api/books
const booksRouter = express.Router();

// GET /api/books/export?format=csv|json
booksRouter.get('/export', (req, res) => {
    const format = String(req.query.format || 'json').toLowerCase();
    if (!['json', 'csv'].includes(format)) throw new HttpError(400, 'format должен быть json или csv');
    logOperation(LOG_FILE, 'EXPORT', `format=${format} user=${req.user.email}`);
    if (format === 'csv') {
        res.set('Content-Type', 'text/csv; charset=utf-8');
        res.set('Content-Disposition', 'attachment; filename="books.csv"');
        return res.send(toCsv(['id', 'title', 'author', 'year', 'genre', 'isbn', 'copiesTotal', 'copiesAvailable'], books));
    }
    res.set('Content-Disposition', 'attachment; filename="books.json"');
    res.json(books);
});

// POST /api/books/import 
booksRouter.post('/import', requireRole('admin'), express.text({ type: () => true, limit: '2mb' }), (req, res) => {
    if (typeof req.body !== 'string' || req.body.trim() === '') {
        throw new HttpError(400, 'Тело запроса пустое. Отправьте CSV-текст (raw/Text или binary-файл)');
    }
    const rows = parseCsv(req.body);
    const header = rows.shift().map(h => h.trim());
    const missing = ['title', 'author', 'year', 'genre'].filter(c => !header.includes(c));
    if (missing.length) throw new HttpError(400, `В CSV нет обязательных колонок: ${missing.join(', ')}`);

    const result = { imported: 0, skipped: 0, errors: [] };
    rows.forEach((cells, index) => {
        const line = index + 2;                                       
        const raw = {};
        header.forEach((name, i) => { if (cells[i] !== undefined && cells[i].trim() !== '') raw[name] = cells[i].trim(); });
        try {
            const data = validateValue(bookSchema(false), raw);
            const candidate = { ...data, isbn: data.isbn || uniqueIsbn() };
            checkDuplicates(candidate);
            const total = data.copiesTotal ?? 1;
            books.push({ id: nextBookId++, ...candidate, copiesTotal: total, copiesAvailable: total, available: total > 0 });
            result.imported++;
        } catch (err) {
            if (!(err instanceof HttpError)) throw err;
            if (err.status === 409) result.skipped++;
            result.errors.push({ line, error: err.message });
        }
    });
    clearCache();
    logOperation(LOG_FILE, 'IMPORT', `импортировано=${result.imported} пропущено=${result.skipped} ошибок=${result.errors.length} user=${req.user.email}`);
    res.status(201).json(result);
});

// GET /api/books/recommendations?genre=фантастика
booksRouter.get('/recommendations', (req, res) => {
    const myReviews = reviews.filter(r => r.userId === req.user.id);
    let genres;
    if (req.query.genre) {
        genres = [String(req.query.genre).toLowerCase()];
    } else {
        const liked = myReviews.filter(r => r.rating >= 4).map(r => books.find(b => b.id === r.bookId)?.genre).filter(Boolean);
        genres = [...new Set(liked)];                                 // жанры книг, которые вам понравились
    }
    const seen = new Set(myReviews.map(r => r.bookId));
    const result = books
        .filter(b => b.available && !seen.has(b.id) && (genres.length === 0 || genres.includes(b.genre)))
        .map(b => ({ ...b, averageRating: averageRating(reviewsOf(b.id)) }))
        .sort((a, b) => (b.averageRating ?? 0) - (a.averageRating ?? 0) || b.year - a.year)
        .slice(0, 10);
    res.json(result);
});

// GET /api/books/available - книги, у которых есть свободные экземпляры
booksRouter.get('/available', cache(CACHE_TTL), (req, res) => {
    res.json(books.filter(b => b.available));
});

booksRouter.get('/', cache(CACHE_TTL), (req, res) => {
    res.json(queryBooks(books, req.query));
});

// GET /api/books/:id - книга с отзывами
booksRouter.get('/:id', cache(CACHE_TTL), (req, res) => {
    const book = findBook(req);
    const list = reviewsOf(book.id);
    res.json({ ...book, averageRating: averageRating(list), reviews: list });
});

// POST /api/books (admin)
booksRouter.post('/', requireRole('admin'), validate(bookSchema(false)), (req, res) => {
    const data = req.body;
    const candidate = { ...data, isbn: data.isbn || uniqueIsbn() };
    checkDuplicates(candidate);
    const total = data.copiesTotal ?? 1;
    const book = { id: nextBookId++, ...candidate, copiesTotal: total, copiesAvailable: total, available: total > 0 };
    books.push(book);
    clearCache();
    logOperation(LOG_FILE, 'CREATE', `id=${book.id} "${book.title}" user=${req.user.email}`);
    res.status(201).json(book);
});

// PUT /api/books/:id (admin)
booksRouter.put('/:id', requireRole('admin'), validate(bookSchema(true)), (req, res) => {
    const book = findBook(req);
    const { copiesTotal, ...fields } = req.body;
    checkDuplicates({ ...book, ...fields }, book.id);
    Object.assign(book, fields);
    if (copiesTotal !== undefined) setCopies(book, copiesTotal);
    clearCache();
    logOperation(LOG_FILE, 'UPDATE', `id=${book.id} user=${req.user.email}`);
    res.json(book);
});

// DELETE /api/books/:id (admin)
booksRouter.delete('/:id', requireRole('admin'), (req, res) => {
    const book = findBook(req);
    books = books.filter(b => b.id !== book.id);
    reviews = reviews.filter(r => r.bookId !== book.id);
    clearCache();
    logOperation(LOG_FILE, 'DELETE', `id=${book.id} "${book.title}" user=${req.user.email}`);
    res.json({ message: `Книга с id=${book.id} успешно удалена` });
});

booksRouter.post('/:id/reviews', validate(reviewSchema), (req, res) => {
    const book = findBook(req);
    if (reviews.some(r => r.bookId === book.id && r.userId === req.user.id)) {
        throw new HttpError(409, 'Вы уже оставили отзыв на эту книгу');
    }
    const review = {
        id: nextReviewId++, bookId: book.id, userId: req.user.id, userName: req.user.name,
        rating: req.body.rating, comment: req.body.comment, createdAt: new Date().toISOString(),
    };
    reviews.push(review);
    clearCache();                                                     
    logOperation(LOG_FILE, 'REVIEW', `book=${book.id} user=${req.user.email} rating=${review.rating}`);
    res.status(201).json(review);
});

app.use('/api/books', authenticate, booksRouter);

app.use(notFound);
app.use(errorHandler);

app.listen(PORT, () => {
    console.log(`Сервер (задание 5) запущен: http://localhost:${PORT}`);
    console.log(`Документация: http://localhost:${PORT}/api-docs`);
    console.log(`Книг: ${books.length}. Админ: admin@example.com / admin123, пользователь: user@example.com / user123`);
});
