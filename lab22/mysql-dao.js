const { GROUP, createPool, title, plural } = require('./db');
const { printAuthor } = require('./lib/author');
const { StudentDAO, ValidationError } = require('./StudentDAO');

const FIRST_NAMES = ['Иван', 'Пётр', 'Алексей', 'Дмитрий', 'Сергей', 'Андрей', 'Николай', 'Анна', 'Мария', 'Елена', 'Ольга', 'Ирина'];
const LAST_NAMES = ['Иванов', 'Петров', 'Сидоров', 'Смирнов', 'Кузнецов', 'Попов', 'Васильев', 'Соколов'];
const GROUPS = [
    ['ББМО-01-23', 40],
    ['ББМО-02-23', 35],
    ['ББМО-03-23', 25],
];

const formatGrade = (grade) => (grade === null ? 'NULL' : grade.toFixed(2));
const found = (n) => `${n} ${plural(n, 'студент', 'студента', 'студентов')}`;

function printStudent(s) {
    console.log(`id=${s.id}, name=${s.name}, group=${s.group_name}, course=${s.course}, grade=${formatGrade(s.grade)}`);
}

function buildSeed() {
    const list = [];
    let index = 0;
    for (const [group, count] of GROUPS) {
        for (let i = 0; i < count; i++) {
            const first = FIRST_NAMES[(index * 7) % FIRST_NAMES.length];
            const last = LAST_NAMES[(index * 5 + i) % LAST_NAMES.length];
            const grade = index % 17 === 0 ? null : Math.round((2.5 + ((index * 37) % 26) / 10) * 10) / 10;
            list.push({ name: `${first} ${last}`, group_name: group, course: 1 + (index % 4), grade });
            index++;
        }
    }
    return list;
}

async function validationDemo(dao) {
    title('Создание с валидацией');
    const created = await dao.create({ name: 'Иван Иванов', group_name: GROUP, course: 2, grade: 4.5 });
    console.log(`✔ Создан: id=${created.id}, name=${created.name}`);

    const invalid = [
        { name: 'И', group_name: GROUP, course: 2, grade: 4 },
        { name: 'Мария Петрова', group_name: 'группа-1', course: 2, grade: 4 },
        { name: 'Пётр Сидоров', group_name: GROUP, course: 7, grade: 4 },
        { name: 'Анна Смирнова', group_name: GROUP, course: 2, grade: 9 },
    ];
    for (const data of invalid) {
        try {
            await dao.create(data);
            console.log('Запись создана, хотя не должна была');
        } catch (err) {
            if (!(err instanceof ValidationError)) throw err;
            console.log(`✖ Ошибка: ${err.message}`);
        }
    }

    for (const student of buildSeed().slice(1, 100)) {
        await dao.create(student);
    }
    console.log('Для демонстрации добавлено ещё 99 студентов (всего 100)');
}

async function paginationDemo(dao) {
    title('Пагинация');
    const result = await dao.findAll({ limit: 5, offset: 0 });
    console.log('findAll({ limit: 5, offset: 0 }):');
    console.log(`Всего: ${result.total}, Страница: ${result.page}/${result.pages}`);
    result.data.forEach(printStudent);

    const last = await dao.findAll({ limit: 5, offset: 95 });
    console.log('findAll({ limit: 5, offset: 95 }):');
    console.log(`Всего: ${last.total}, Страница: ${last.page}/${last.pages}`);
    last.data.forEach(printStudent);
}

async function sortDemo(dao) {
    title('Сортировка');
    const byGrade = await dao.findAll({ sort: 'grade_desc', limit: 3 });
    console.log("findAll({ sort: 'grade_desc', limit: 3 }):");
    byGrade.data.forEach(printStudent);

    const byName = await dao.findAll({ sort: 'name_asc', limit: 3 });
    console.log("findAll({ sort: 'name_asc', limit: 3 }):");
    byName.data.forEach(printStudent);
}

async function filterDemo(dao) {
    title('Фильтры');
    const course = await dao.findAll({ group_name: GROUP, course: 2 });
    console.log(`findAll({ group_name: '${GROUP}', course: 2 }):`);
    console.log(`Найдено: ${found(course.total)}`);

    const grades = await dao.findAll({ grade_min: 4.0, grade_max: 5.0 });
    console.log('findAll({ grade_min: 4.0, grade_max: 5.0 }):');
    console.log(`Найдено: ${found(grades.total)}`);

    const combined = await dao.findAll({ group_name: GROUP, course: 2, grade_min: 4.0, sort: 'grade_desc', limit: 3 });
    console.log(`findAll({ group_name: '${GROUP}', course: 2, grade_min: 4.0, sort: 'grade_desc', limit: 3 }):`);
    console.log(`Найдено: ${found(combined.total)}, показано: ${combined.data.length}`);
    combined.data.forEach(printStudent);
}

async function searchDemo(dao) {
    title('Поиск');
    const list = await dao.search('Иван');
    console.log("search('Иван'):");
    console.log(`Найдено: ${found(list.length)}`);
    list.slice(0, 5).forEach((s) => console.log(`id=${s.id}, name=${s.name}`));
    if (list.length > 5) console.log('...');
}

async function statsDemo(dao) {
    title('Статистика');
    const stats = await dao.getStats();
    console.log(`Всего студентов: ${stats.total}`);
    console.log(`Средний балл: ${stats.averageGrade.toFixed(2)}`);
    console.log(`Минимальная оценка: ${stats.minGrade.toFixed(2)}`);
    console.log(`Максимальная оценка: ${stats.maxGrade.toFixed(2)}`);
    console.log('По группам:');
    Object.entries(stats.byGroup).forEach(([group, count]) => console.log(`${group}: ${count}`));
    console.log('По курсам:');
    Object.entries(stats.byCourse).forEach(([course, count]) => console.log(`${course} курс: ${count}`));
}

async function updateDeleteDemo(dao) {
    title('Обновление и удаление');
    const updated = await dao.update(1, { grade: 4.8 });
    console.log(`✔ update(1, { grade: 4.8 }): grade=${formatGrade(updated.grade)}`);
    const missing = await dao.update(9999, { grade: 4 });
    console.log(`update(9999, ...): ${missing === null ? 'студент не найден (null)' : 'обновлён'}`);
    const removed = await dao.delete(100);
    console.log(`✔ delete(100): ${removed ? 'удалён' : 'не найден'}`);
    const again = await dao.delete(100);
    console.log(`delete(100) повторно: ${again ? 'удалён' : 'не найден (false)'}`);
}

async function main() {
    printAuthor();
    let pool;
    try {
        pool = await createPool();
        const dao = new StudentDAO(pool);
        console.log(`StudentDAO (группа ${GROUP})`);
        await dao.ensureSchema();
        await dao.reset();
        await validationDemo(dao);
        await paginationDemo(dao);
        await sortDemo(dao);
        await filterDemo(dao);
        await searchDemo(dao);
        await statsDemo(dao);
        await updateDeleteDemo(dao);
    } catch (err) {
        console.error(`✖ Ошибка [${err.code || err.name}]: ${err.message}`);
        process.exitCode = 1;
    } finally {
        if (pool) await pool.end();
    }
}

main();
