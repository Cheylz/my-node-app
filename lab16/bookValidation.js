function validateBook(body, partial = false) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Тело запроса должно быть JSON-объектом';
    const { title, author, year, genre } = body;
    const maxYear = new Date().getFullYear();

    if (!partial && (title === undefined || author === undefined || year === undefined)) {
        return 'Обязательные поля: title, author, year';
    }
    if (partial && title === undefined && author === undefined && year === undefined && genre === undefined) {
        return 'Нужно передать хотя бы одно поле: title, author, year, genre';
    }
    if (title !== undefined && (typeof title !== 'string' || title.trim() === '')) return 'Поле "title" не должно быть пустым';
    if (author !== undefined && (typeof author !== 'string' || author.trim() === '')) return 'Поле "author" не должно быть пустым';
    if (year !== undefined && (!Number.isInteger(year) || year < 1 || year > maxYear)) {
        return `Поле "year" должно быть целым числом от 1 до ${maxYear}`;
    }
    if (genre !== undefined && (typeof genre !== 'string' || genre.trim() === '')) return 'Поле "genre" должно быть непустой строкой';
    return null;
}

module.exports = { validateBook };
