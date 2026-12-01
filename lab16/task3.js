
const express = require('express');
const compression = require('compression');
const { HttpError } = require('./errors');
const { logger, createRateLimiter, asyncHandler, notFound, errorHandler } = require('./middleware');
const { generateBooks } = require('./booksGenerator');

const PORT = 3000;
const GROUP = 'ББМО-01-23';

const app = express();
const books = generateBooks(GROUP, 100);          

app.use(logger);                                 
app.use(compression({ threshold: 0 }));           
app.use(createRateLimiter({ limit: 100 }));       
app.use(express.json());

app.get('/', (req, res) => {
    res.json({ message: 'Сервер работает', routes: ['/api/books', '/api/books/:id', '/error', '/async-error'] });
});

app.get('/api/books', (req, res) => {
    res.json(books);
});

app.get('/api/books/:id', (req, res) => {
    const book = books.find(b => b.id === Number(req.params.id));
    if (!book) throw new HttpError(404, 'Книга не найдена');   
    res.json(book);
});

app.get('/error', () => {
    throw new Error('Тестовая синхронная ошибка');
});

app.get('/async-error', asyncHandler(async () => {
    await new Promise(resolve => setTimeout(resolve, 100));
    throw new Error('Тестовая асинхронная ошибка');
}));

app.use(notFound);                             
app.use(errorHandler);                            

app.listen(PORT, () => {
    console.log(`Сервер (задание 3) запущен: http://localhost:${PORT}`);
});
