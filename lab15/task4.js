const Koa = require('koa');
const Router = require('@koa/router');
const bodyParser = require('koa-bodyparser');

const app = new Koa();
const router = new Router({ prefix: '/students' });

function getAdmissionYear(group) {
    return 2000 + Number(group.split('-')[2]);   
}

function getCourseByGroup(group) {
    const now = new Date();
    const academicStart = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    const course = academicStart - getAdmissionYear(group) + 1;
    return Math.min(4, Math.max(1, course));     
}

let students = [
    { id: 1, name: 'Никитос',   group: '478', course: 4 },
    { id: 2, name: 'Илюха', group: '478', course: 4 },
    { id: 3, name: 'Пётр', group: '477', course: 4 },
];
let nextId = 4;

const GROUP_RE = /^[А-ЯЁA-Z]{4}-\d{2}-\d{2}$/;   

function validate(body, partial = false) {
    if (!body || typeof body !== 'object') return 'Тело запроса должно быть JSON-объектом';
    const { name, group, course } = body;

    if (!partial && (name === undefined || group === undefined))
        return 'Обязательные поля: name, group';
    if (name !== undefined && (typeof name !== 'string' || name.trim() === ''))
        return 'Поле "name" должно быть непустой строкой';
    if (group !== undefined && !GROUP_RE.test(group))
        return 'Поле "group" должно быть в формате "ББМО-01-23"';
    if (course !== undefined && (!Number.isInteger(course) || course < 1 || course > 4))
        return 'Поле "course" должно быть целым числом от 1 до 4';
    return null;
}

function findStudent(ctx) {
    const student = students.find(s => s.id === Number(ctx.params.id));
    if (!student) {
        ctx.status = 404;
        ctx.body = { error: `Студент с id=${ctx.params.id} не найден` };
    }
    return student;
}

router.get('/', ctx => {
    const { group } = ctx.query;
    ctx.body = group ? students.filter(s => s.group === group) : students;
});

router.get('/:id', ctx => {
    const student = findStudent(ctx);
    if (student) ctx.body = student;
});

router.post('/', ctx => {
    const body = ctx.request.body;
    const error = validate(body);
    if (error) { ctx.status = 400; ctx.body = { error }; return; }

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
    if (!student) return;

    const body = ctx.request.body;
    const error = validate(body, true);
    if (error) { ctx.status = 400; ctx.body = { error }; return; }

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
    if (!student) return;
    students = students.filter(s => s.id !== student.id);
    ctx.body = { message: `Студент с id=${student.id} успешно удалён` };
});

app.use(bodyParser());     
app.use(router.routes());
app.use(router.allowedMethods());

app.listen(3000, () => console.log('Сервер запущен: http://localhost:3000/students'));