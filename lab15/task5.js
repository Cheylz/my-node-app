
const Koa = require('koa');
const Router = require('@koa/router');
const bodyParser = require('koa-bodyparser');

const PORT = 3000;
const GROUP = 'ББМО-01-23';


const GROUP_RE = /^[А-ЯЁA-Z]{4}-\d{2}-\d{2}$/;

function getAdmissionYear(group) {
    return 2000 + Number(group.split('-')[2]);      
}

function getCourseByGroup(group) {
    const now = new Date();
    const academicStart = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    return Math.min(4, Math.max(1, academicStart - getAdmissionYear(group) + 1));
}


function seedFromGroup(group) {
    let h = 2166136261;
    for (const ch of group) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
}

function createRandom(seed) {                           
    let a = seed;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}


const MALE = ['Александр', 'Алексей', 'Алекс', 'Андрей', 'Антон', 'Артём', 'Виктор', 'Дмитрий', 'Евгений', 'Иван',
    'Игорь', 'Кирилл', 'Максим', 'Михаил', 'Никита', 'Николай', 'Олег', 'Павел', 'Роман', 'Сергей'];
const FEMALE = ['Александра', 'Алёна', 'Алла', 'Анастасия', 'Анна', 'Валерия', 'Виктория', 'Дарья', 'Екатерина',
    'Елена', 'Ксения', 'Мария', 'Наталья', 'Ольга', 'Полина', 'Светлана', 'София', 'Татьяна', 'Юлия', 'Яна'];
const SURNAMES = [['Иванов', 'Иванова'], ['Смирнов', 'Смирнова'], ['Кузнецов', 'Кузнецова'], ['Попов', 'Попова'],
    ['Васильев', 'Васильева'], ['Петров', 'Петрова'], ['Соколов', 'Соколова'], ['Михайлов', 'Михайлова'],
    ['Новиков', 'Новикова'], ['Фёдоров', 'Фёдорова'], ['Морозов', 'Морозова'], ['Волков', 'Волкова'],
    ['Алексеев', 'Алексеева'], ['Лебедев', 'Лебедева'], ['Семёнов', 'Семёнова'], ['Егоров', 'Егорова'],
    ['Павлов', 'Павлова'], ['Козлов', 'Козлова'], ['Степанов', 'Степанова'], ['Николаев', 'Николаева']];

function generateStudents(baseGroup, count) {
    const rnd = createRandom(seedFromGroup(baseGroup));
    const pick = arr => arr[Math.floor(rnd() * arr.length)];

    // группы: ББМО-01-23, ББМО-02-23, ББМО-01-24, ББМО-02-24, ...
    const prefix = baseGroup.split('-')[0];
    const baseYear = Number(baseGroup.split('-')[2]);
    const groups = [];
    for (let y = baseYear; y <= baseYear + 3; y++) {
        for (const num of ['01', '02']) groups.push(`${prefix}-${num}-${String(y).padStart(2, '0')}`);
    }

    const list = [];
    for (let id = 1; id <= count; id++) {
        const female = rnd() < 0.5;
        const name = `${pick(female ? FEMALE : MALE)} ${pick(SURNAMES)[female ? 1 : 0]}`;
        const group = pick(groups);
        list.push({ id, name, group, course: getCourseByGroup(group) });
    }
    return list;
}

let students = generateStudents(GROUP, 50);
let nextId = 51;


class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}

function validateStudent(body, partial = false) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Тело запроса должно быть JSON-объектом';
    const { name, group, course } = body;
    if (!partial && (name === undefined || group === undefined)) return 'Обязательные поля: name, group';
    if (name !== undefined && (typeof name !== 'string' || name.trim() === '')) return 'Поле "name" должно быть непустой строкой';
    if (group !== undefined && !GROUP_RE.test(group)) return 'Поле "group" должно быть в формате "ББМО-01-23"';
    if (course !== undefined && (!Number.isInteger(course) || course < 1 || course > 4)) return 'Поле "course" должно быть целым числом от 1 до 4';
    return null;
}

function findStudent(ctx) {
    const student = students.find(s => s.id === Number(ctx.params.id));
    if (!student) throw new HttpError(404, `Студент с id=${ctx.params.id} не найден`);
    return student;
}


function intParam(value, name, min, max, def) {
    if (value === undefined || value === '') return def;
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || (max !== undefined && n > max)) {
        throw new HttpError(400, `Параметр "${name}" должен быть целым числом от ${min}${max !== undefined ? ' до ' + max : ''}`);
    }
    return n;
}

function queryStudents(query) {
    const limit = intParam(query.limit, 'limit', 1, 100, 10);
    const offset = intParam(query.offset, 'offset', 0, undefined, 0);

    let result = [...students];

    if (query.group) result = result.filter(s => s.group === query.group);

    if (query.search) {                                              // поиск без учёта регистра
        const needle = String(query.search).toLowerCase();
        result = result.filter(s => s.name.toLowerCase().includes(needle));
    }

    if (query.sort) {                                                // sort=name | sort=-name | sort=course
        const desc = query.sort.startsWith('-');
        const field = desc ? query.sort.slice(1) : query.sort;
        if (!['id', 'name', 'group', 'course'].includes(field)) {
            throw new HttpError(400, 'Сортировка возможна по полям: id, name, group, course');
        }
        result.sort((a, b) => {
            const cmp = typeof a[field] === 'string' ? a[field].localeCompare(b[field], 'ru') : a[field] - b[field];
            return (desc ? -cmp : cmp) || a.id - b.id;
        });
    }

    const total = result.length;                                     // считаем ДО пагинации
    return { total, limit, offset, data: result.slice(offset, offset + limit) };
}


const app = new Koa();
const router = new Router({ prefix: '/students' });

router.get('/', ctx => { ctx.body = queryStudents(ctx.query); });

router.get('/:id', ctx => { ctx.body = findStudent(ctx); });

router.post('/', ctx => {
    const body = ctx.request.body;
    const error = validateStudent(body);
    if (error) throw new HttpError(400, error);
    const student = {
        id: nextId++,
        name: body.name.trim(),
        group: body.group,
        course: body.course ?? getCourseByGroup(body.group),
    };
    students.push(student);
    ctx.status = 201;
    ctx.body = student;
});

router.put('/:id', ctx => {
    const student = findStudent(ctx);
    const body = ctx.request.body;
    const error = validateStudent(body, true);
    if (error) throw new HttpError(400, error);
    if (body.name !== undefined) student.name = body.name.trim();
    if (body.group !== undefined) {
        student.group = body.group;
        if (body.course === undefined) student.course = getCourseByGroup(body.group);
    }
    if (body.course !== undefined) student.course = body.course;
    ctx.body = student;
});

router.delete('/:id', ctx => {
    const student = findStudent(ctx);
    students = students.filter(s => s.id !== student.id);
    ctx.body = { message: `Студент с id=${student.id} успешно удалён` };
});

// ---------- 6. Подключение ----------
app.use(async (ctx, next) => {                                       // обработчик ошибок - самым первым
    try {
        await next();
    } catch (err) {
        const status = err.status || 500;
        ctx.status = status;
        ctx.body = {
            error: status === 500 ? 'Внутренняя ошибка сервера' : (err instanceof HttpError ? err.message : 'Невалидный JSON'),
            status,
        };
    }
});
app.use(bodyParser({ enableTypes: ['json'] }));
app.use(router.routes());
app.use(router.allowedMethods());

app.listen(PORT, () => {
    console.log(`Сервер запущен: http://localhost:${PORT}/students`);
    console.log(`Сгенерировано студентов: ${students.length}`);
});