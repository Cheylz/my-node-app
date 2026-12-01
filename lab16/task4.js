
const path = require('path');
const express = require('express');
const { HttpError } = require('./errors');
const { logger, notFound, errorHandler, logOperation } = require('./middleware');
const { generateBooks } = require('./booksGenerator');
const { queryBooks } = require('./bookQuery');
const { validateBook } = require('./bookValidation');

const PORT = 3000;
const GROUP = 'ББМО-01-23';
const LOG_FILE = path.join(__dirname, 'operations.log');

const app = express();
app.use(logger);
app.use(express.json());

let books = generateBooks(GROUP, 100).slice(0, 15).map(({ id, title, author, year, genre }) => ({ id, title, author, year, genre }));
let nextId = books.length + 1;

const sameBook = (a, b) =>
    a.title.trim().toLowerCase() === b.title.trim().toLowerCase() &&
    a.author.trim().toLowerCase() === b.author.trim().toLowerCase();

function findBook(req) {
    const book = books.find(b => b.id === Number(req.params.id));
    if (!book) throw new HttpError(404, `Книга с id=${req.params.id} не найдена`);
    return book;
}

app.get('/api/books', (req, res) => {
    const result = queryBooks(books, req.query);
    logOperation(LOG_FILE, 'LIST', `query=${JSON.stringify(req.query)} найдено=${result.total}`);
    res.json(result);
});

app.get('/api/books/stats', (req, res) => {
    const byAuthor = {};
    const byGenre = {};
    for (const b of books) {
        byAuthor[b.author] = (byAuthor[b.author] || 0) + 1;
        byGenre[b.genre || 'не указан'] = (byGenre[b.genre || 'не указан'] || 0) + 1;
    }
    const years = books.map(b => b.year);
    logOperation(LOG_FILE, 'STATS', `всего=${books.length}`);
    res.json({
        total: books.length,
        byAuthor,
        oldestYear: years.length ? Math.min(...years) : null,
        newestYear: years.length ? Math.max(...years) : null,
        byGenre,
    });
});

app.get('/api/books/:id', (req, res) => {
    const book = findBook(req);
    logOperation(LOG_FILE, 'GET', `id=${book.id}`);
    res.json(book);
});

app.post('/api/books', (req, res) => {
    const error = validateBook(req.body);
    if (error) throw new HttpError(400, error);

    const { title, author, year, genre } = req.body;
    const candidate = { title, author };
    if (books.some(b => sameBook(b, candidate))) {
        throw new HttpError(409, 'Книга с таким названием и автором уже существует');   
    }
    const book = { id: nextId++, title: title.trim(), author: author.trim(), year, genre: genre ? genre.trim() : undefined };
    books.push(book);
    logOperation(LOG_FILE, 'CREATE', `id=${book.id} "${book.title}" — ${book.author}`);
    res.status(201).json(book);
});

app.put('/api/books/:id', (req, res) => {
    const book = findBook(req);
    const error = validateBook(req.body, true);
    if (error) throw new HttpError(400, error);

    const { title, author, year, genre } = req.body;
    const updated = {
        ...book,
        ...(title !== undefined && { title: title.trim() }),
        ...(author !== undefined && { author: author.trim() }),
        ...(year !== undefined && { year }),
        ...(genre !== undefined && { genre: genre.trim() }),
    };
    if (books.some(b => b.id !== book.id && sameBook(b, updated))) {
        throw new HttpError(409, 'Книга с таким названием и автором уже существует');
    }
    Object.assign(book, updated);
    logOperation(LOG_FILE, 'UPDATE', `id=${book.id}`);
    res.json(book);
});

app.delete('/api/books/:id', (req, res) => {
    const book = findBook(req);
    books = books.filter(b => b.id !== book.id);
    logOperation(LOG_FILE, 'DELETE', `id=${book.id} "${book.title}"`);
    res.json({ message: `Книга с id=${book.id} успешно удалена` });
});

app.use(notFound);
app.use(errorHandler);

app.listen(PORT, () => {
    console.log(`Сервер (задание 4) запущен: http://localhost:${PORT}/api/books`);
    console.log(`Операции записываются в файл: ${LOG_FILE}`);
});
