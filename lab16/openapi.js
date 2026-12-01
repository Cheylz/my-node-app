
const json = schema => ({ 'application/json': { schema } });
const ref = name => ({ $ref: `#/components/schemas/${name}` });
const errorResponse = description => ({ description, content: json(ref('Error')) });
const secured = [{ bearerAuth: [] }];
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer' }, example: 1 };
const q = (name, type, description, example) => ({ name, in: 'query', required: false, description, schema: { type }, example });

const unauthorized = errorResponse('Нет токена или он недействителен');
const forbidden = errorResponse('Недостаточно прав (нужна роль admin)');
const notFoundBook = errorResponse('Книга не найдена');
const badRequest = errorResponse('Невалидные данные');

module.exports = {
    openapi: '3.0.3',
    info: { title: 'Library API', version: '1.0.0', description: 'Лабораторная работа №16 - REST API библиотеки на Express.js' },
    servers: [{ url: 'http://localhost:3000' }],
    tags: [{ name: 'Auth' }, { name: 'Books' }, { name: 'Admin' }],
    components: {
        securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
        schemas: {
            Error: { type: 'object', properties: { error: { type: 'string', example: 'Книга не найдена' }, status: { type: 'integer', example: 404 } } },
            Book: {
                type: 'object',
                properties: {
                    id: { type: 'integer', example: 1 },
                    title: { type: 'string', example: 'Мастер и Маргарита' },
                    author: { type: 'string', example: 'Михаил Булгаков' },
                    year: { type: 'integer', example: 1967 },
                    genre: { type: 'string', example: 'роман' },
                    isbn: { type: 'string', example: '9785170000005' },
                    copiesTotal: { type: 'integer', example: 3 },
                    copiesAvailable: { type: 'integer', example: 2 },
                    available: { type: 'boolean', example: true },
                },
            },
            BookInput: {
                type: 'object',
                required: ['title', 'author', 'year', 'genre'],
                properties: {
                    title: { type: 'string', example: 'Мастер и Маргарита' },
                    author: { type: 'string', example: 'Михаил Булгаков' },
                    year: { type: 'integer', example: 1967 },
                    genre: { type: 'string', example: 'роман' },
                    isbn: { type: 'string', description: 'ISBN-13 (если не указан - сгенерируется)', example: '9785170000005' },
                    copiesTotal: { type: 'integer', example: 3 },
                },
            },
            Review: {
                type: 'object',
                properties: {
                    id: { type: 'integer' }, bookId: { type: 'integer' }, userName: { type: 'string', example: 'Анна' },
                    rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 }, comment: { type: 'string', example: 'Отличная книга' },
                    createdAt: { type: 'string', format: 'date-time' },
                },
            },
            BookList: {
                type: 'object',
                properties: {
                    total: { type: 'integer' }, page: { type: 'integer' }, limit: { type: 'integer' }, totalPages: { type: 'integer' },
                    data: { type: 'array', items: ref('Book') },
                },
            },
        },
    },
    paths: {
        '/auth/register': {
            post: {
                tags: ['Auth'], summary: 'Регистрация пользователя',
                requestBody: { required: true, content: json({ type: 'object', required: ['email', 'password', 'name'], properties: { email: { type: 'string', example: 'ivan@example.com' }, password: { type: 'string', example: 'secret123' }, name: { type: 'string', example: 'Иван' } } }) },
                responses: { 201: { description: 'Пользователь зарегистрирован' }, 400: badRequest, 409: errorResponse('Email уже занят') },
            },
        },
        '/auth/login': {
            post: {
                tags: ['Auth'], summary: 'Вход (возвращает JWT). Админ по умолчанию: admin@example.com / admin123',
                requestBody: { required: true, content: json({ type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', example: 'admin@example.com' }, password: { type: 'string', example: 'admin123' } } }) },
                responses: { 200: { description: 'JWT токен', content: json({ type: 'object', properties: { token: { type: 'string' } } }) }, 401: errorResponse('Неверный email или пароль') },
            },
        },
        '/api/books': {
            get: {
                tags: ['Books'], summary: 'Список книг (фильтры, пагинация, сортировка, поиск). Кеш 5 минут', security: secured,
                parameters: [
                    q('author', 'string', 'Фильтр по автору', 'Толстой'), q('genre', 'string', 'Фильтр по жанру', 'роман'),
                    q('year', 'integer', 'Год издания', 1869), q('yearFrom', 'integer', 'Год от', 1800), q('yearTo', 'integer', 'Год до', 1900),
                    q('available', 'boolean', 'Только доступные (true) / недоступные (false)'),
                    q('search', 'string', 'Поиск по названию или автору', 'война'),
                    q('sort', 'string', 'Поле сортировки: title, author, year, genre, id; "-" в начале - по убыванию', '-year'),
                    q('limit', 'integer', 'Книг на странице (1-100, по умолчанию 10)', 10), q('page', 'integer', 'Номер страницы', 1),
                ],
                responses: { 200: { description: 'Список', content: json(ref('BookList')) }, 400: badRequest, 401: unauthorized },
            },
            post: {
                tags: ['Books'], summary: 'Добавить книгу (только admin)', security: secured,
                requestBody: { required: true, content: json(ref('BookInput')) },
                responses: { 201: { description: 'Создана', content: json(ref('Book')) }, 400: badRequest, 401: unauthorized, 403: forbidden, 409: errorResponse('Дубликат (название+автор или ISBN)') },
            },
        },
        '/api/books/{id}': {
            get: {
                tags: ['Books'], summary: 'Книга с отзывами читателей', security: secured, parameters: [idParam],
                responses: { 200: { description: 'Книга', content: json({ allOf: [ref('Book'), { type: 'object', properties: { averageRating: { type: 'number', example: 4.5 }, reviews: { type: 'array', items: ref('Review') } } }] }) }, 401: unauthorized, 404: notFoundBook },
            },
            put: {
                tags: ['Books'], summary: 'Обновить книгу (только admin)', security: secured, parameters: [idParam],
                requestBody: { required: true, content: json({ type: 'object', properties: { title: { type: 'string' }, author: { type: 'string' }, year: { type: 'integer' }, genre: { type: 'string' }, isbn: { type: 'string' }, copiesTotal: { type: 'integer' } } }) },
                responses: { 200: { description: 'Обновлена', content: json(ref('Book')) }, 400: badRequest, 401: unauthorized, 403: forbidden, 404: notFoundBook, 409: errorResponse('Дубликат') },
            },
            delete: {
                tags: ['Books'], summary: 'Удалить книгу (только admin)', security: secured, parameters: [idParam],
                responses: { 200: { description: 'Удалена' }, 401: unauthorized, 403: forbidden, 404: notFoundBook },
            },
        },
        '/api/books/{id}/reviews': {
            post: {
                tags: ['Books'], summary: 'Добавить отзыв к книге (одна книга - один отзыв от пользователя)', security: secured, parameters: [idParam],
                requestBody: { required: true, content: json({ type: 'object', required: ['rating'], properties: { rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 }, comment: { type: 'string', example: 'Отличная книга' } } }) },
                responses: { 201: { description: 'Отзыв добавлен', content: json(ref('Review')) }, 400: badRequest, 401: unauthorized, 404: notFoundBook, 409: errorResponse('Вы уже оставили отзыв') },
            },
        },
        '/api/books/export': {
            get: {
                tags: ['Books'], summary: 'Экспорт всех книг в CSV или JSON', security: secured,
                parameters: [{ name: 'format', in: 'query', schema: { type: 'string', enum: ['json', 'csv'], default: 'json' } }],
                responses: { 200: { description: 'Файл со всеми книгами', content: { 'text/csv': { schema: { type: 'string' } }, 'application/json': { schema: { type: 'array', items: ref('Book') } } } }, 401: unauthorized },
            },
        },
        '/api/books/import': {
            post: {
                tags: ['Books'], summary: 'Импорт книг из CSV (только admin). Колонки: title,author,year,genre[,isbn,copiesTotal]', security: secured,
                requestBody: { required: true, content: { 'text/csv': { schema: { type: 'string', example: 'title,author,year,genre\nНовая книга,Автор Авторов,2020,роман' } } } },
                responses: { 201: { description: 'Результат импорта: imported, skipped, errors' }, 400: badRequest, 401: unauthorized, 403: forbidden },
            },
        },
        '/api/books/recommendations': {
            get: {
                tags: ['Books'], summary: 'Рекомендации по жанру (genre, либо по вашим отзывам, либо самые популярные)', security: secured,
                parameters: [q('genre', 'string', 'Жанр', 'фантастика')],
                responses: { 200: { description: 'До 10 доступных книг', content: json({ type: 'array', items: ref('Book') }) }, 400: badRequest, 401: unauthorized },
            },
        },
        '/api/books/available': {
            get: {
                tags: ['Books'], summary: 'Книги, которые сейчас есть в библиотеке (не все экземпляры на руках). Кеш 5 минут', security: secured,
                responses: { 200: { description: 'Список', content: json({ type: 'array', items: ref('Book') }) }, 401: unauthorized },
            },
        },
        '/api/admin/users': {
            get: { tags: ['Admin'], summary: 'Список пользователей (только admin)', security: secured, responses: { 200: { description: 'Пользователи без паролей' }, 401: unauthorized, 403: forbidden } },
        },
        '/api/admin/users/{id}/role': {
            put: {
                tags: ['Admin'], summary: 'Изменить роль пользователя (только admin)', security: secured, parameters: [idParam],
                requestBody: { required: true, content: json({ type: 'object', required: ['role'], properties: { role: { type: 'string', enum: ['user', 'admin'] } } }) },
                responses: { 200: { description: 'Роль изменена' }, 400: badRequest, 401: unauthorized, 403: forbidden, 404: errorResponse('Пользователь не найден') },
            },
        },
    },
};
