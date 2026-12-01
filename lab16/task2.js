
const express = require('express');
const { validateBook } = require('./bookValidation');

const PORT = 3000;
const app = express();
app.use(express.json());                                   

let books = [
    { id: 1, title: 'Война и мир', author: 'Толстой', year: 1869 },
    { id: 2, title: 'Анна Каренина', author: 'Толстой', year: 1877 },
    { id: 3, title: 'Преступление и наказание', author: 'Достоевский', year: 1866 },
];
let nextId = 4;

function findBook(req, res) {
    const book = books.find(b => b.id === Number(req.params.id));
    if (!book) res.status(404).json({ error: `Книга с id=${req.params.id} не найдена` });
    return book;
}

app.get('/api/books', (req, res) => {
    res.json(books);
});

app.get('/api/books/search', (req, res) => {
    const { author } = req.query;
    if (!author) return res.status(400).json({ error: 'Укажите параметр author, например ?author=Толстой' });
    res.json(books.filter(b => b.author.toLowerCase().includes(String(author).toLowerCase())));
});

app.get('/api/books/:id', (req, res) => {
    const book = findBook(req, res);
    if (book) res.json(book);
});

app.post('/api/books', (req, res) => {
    const error = validateBook(req.body);
    if (error) return res.status(400).json({ error });

    const { title, author, year } = req.body;
    const book = { id: nextId++, title: title.trim(), author: author.trim(), year };
    books.push(book);
    res.status(201).json(book);
});

app.put('/api/books/:id', (req, res) => {
    const book = findBook(req, res);
    if (!book) return;

    const error = validateBook(req.body, true);
    if (error) return res.status(400).json({ error });

    const { title, author, year } = req.body;
    if (title !== undefined) book.title = title.trim();
    if (author !== undefined) book.author = author.trim();
    if (year !== undefined) book.year = year;
    res.json(book);
});

app.delete('/api/books/:id', (req, res) => {
    const book = findBook(req, res);
    if (!book) return;
    books = books.filter(b => b.id !== book.id);
    res.json({ message: `Книга с id=${book.id} успешно удалена` });
});


app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Невалидный JSON' });
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

app.listen(PORT, () => {
    console.log(`Сервер (задание 2) запущен: http://localhost:${PORT}/api/books`);
});
