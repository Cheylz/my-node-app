const fs = require('fs');
const { Readable, Writable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { once } = require('events');

const GROUP = '478';
const TOTAL = 10000;
const BATCH = 100;
const MIN_GRADE = 3;
const TIMEOUT_MS = 10000;
const DEMO_TIMEOUT_MS = 1000;
const SINK_BATCH = 100;
const SINK_DELAY_MS = 60;
const PROGRESS_STEP = 20;
const BAR_WIDTH = 20;
const SHOWN_BACKPRESSURE_EVENTS = 3;
const OUTPUT = 'students.csv';
const OUTPUT_ASYNC = 'students-async.csv';
const OUTPUT_TIMEOUT = 'students-timeout.csv';
const ERRORS = 'errors.log';
const CSV_HEADER = 'id,name,group,course,grade,averageGrade\n';

const MALE_NAMES = ['Иван', 'Пётр', 'Алексей', 'Дмитрий', 'Сергей', 'Андрей', 'Николай', 'Михаил', 'Егор', 'Максим'];
const FEMALE_NAMES = ['Анна', 'Мария', 'Елена', 'Ольга', 'Наталья', 'Екатерина', 'Ирина', 'Татьяна', 'Юлия', 'Светлана'];
const SURNAMES = ['Иванов', 'Петров', 'Смирнов', 'Кузнецов', 'Попов', 'Васильев', 'Соколов', 'Михайлов', 'Новиков', 'Морозов'];

const pad = (n) => String(n).padStart(2, '0');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const round1 = (x) => Math.round(x * 10) / 10;
const round2 = (x) => Math.round(x * 100) / 100;
const seconds = (ms) => (ms / 1000).toFixed(1);
const rate = (count, ms) => Math.round(count / (ms / 1000));
const title = (text) => console.log(`\n${text}`);

function timestamp(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatSize(bytes) {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
    return `${(bytes / 1024 / 1024).toFixed(2)} МБ`;
}

function bar(percent) {
    const filled = Math.round((percent / 100) * BAR_WIDTH);
    return '█'.repeat(filled) + '░'.repeat(BAR_WIDTH - filled);
}

function seedFromGroup(group) {
    let hash = 2166136261;
    for (const char of group) {
        hash ^= char.codePointAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

function createRandom(seed) {
    let a = seed | 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function validateStudent(student) {
    if (!Number.isInteger(student.id)) return 'некорректный id';
    if (typeof student.name !== 'string' || student.name.trim() === '') return 'отсутствует name';
    if (student.group !== GROUP) return 'некорректный group';
    if (!Number.isInteger(student.course) || student.course < 1 || student.course > 4) return 'некорректный course';
    if (typeof student.grade !== 'number' || Number.isNaN(student.grade) || student.grade < 1 || student.grade > 5) {
        return 'некорректный grade';
    }
    return null;
}

function createEnricher() {
    let sum = 0;
    let count = 0;
    return (student) => {
        sum += student.grade;
        count++;
        return { ...student, averageGrade: round2(sum / count) };
    };
}

const passesFilter = (student) => student.grade > MIN_GRADE;

function csvEscape(value) {
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsvLine(student) {
    return [
        student.id,
        csvEscape(student.name),
        student.group,
        student.course,
        student.grade.toFixed(1),
        student.averageGrade.toFixed(2),
    ].join(',') + '\n';
}

function appendLog(message) {
    fs.appendFileSync(ERRORS, `[${timestamp()}] [${GROUP}] ${message}\n`);
}

class StudentSource extends Readable {
    constructor(stats) {
        super({ objectMode: true, highWaterMark: BATCH });
        this.stats = stats;
        this.random = createRandom(seedFromGroup(GROUP));
        this.nextId = 1;
    }

    pick(list) {
        return list[Math.floor(this.random() * list.length)];
    }

    createStudent(id) {
        const female = this.random() < 0.5;
        const first = this.pick(female ? FEMALE_NAMES : MALE_NAMES);
        const surname = this.pick(SURNAMES) + (female ? 'а' : '');
        const student = {
            id,
            name: `${first} ${surname}`,
            group: GROUP,
            course: 1 + Math.floor(this.random() * 4),
            grade: round1(2.4 + this.random() * 2.6),
        };
        const damaged = this.random() < 0.0013;
        const kind = Math.floor(this.random() * 3);
        if (damaged) {
            if (kind === 0) delete student.name;
            if (kind === 1) student.grade = 'нет оценки';
            if (kind === 2) student.course = 9;
        }
        return student;
    }

    _read() {
        if (this.nextId > TOTAL) {
            this.push(null);
            return;
        }
        const last = Math.min(this.nextId + BATCH - 1, TOTAL);
        const batch = [];
        for (; this.nextId <= last; this.nextId++) {
            batch.push(this.createStudent(this.nextId));
        }
        this.stats.generated += batch.length;
        batch.forEach((student) => this.push(student));
    }
}

class ValidateTransform extends Transform {
    constructor(context) {
        super({ objectMode: true, highWaterMark: 16 });
        this.context = context;
    }

    _transform(student, encoding, callback) {
        const { stats, logger } = this.context;
        stats.processed++;
        this.context.reportProgress();
        const reason = validateStudent(student);
        if (reason) {
            stats.errors++;
            logger.validation(student.id, reason);
            callback();
            return;
        }
        stats.validated++;
        callback(null, student);
    }
}

class EnrichTransform extends Transform {
    constructor(context) {
        super({ objectMode: true, highWaterMark: 16 });
        this.context = context;
        this.enrich = createEnricher();
    }

    _transform(student, encoding, callback) {
        this.context.stats.enriched++;
        callback(null, this.enrich(student));
    }
}

class FilterTransform extends Transform {
    constructor(predicate, context) {
        super({ objectMode: true, highWaterMark: 16 });
        this.predicate = predicate;
        this.context = context;
    }

    _transform(student, encoding, callback) {
        if (this.predicate(student)) {
            this.context.stats.filtered++;
            callback(null, student);
        } else {
            callback();
        }
    }
}

class FormatTransform extends Transform {
    constructor() {
        super({ writableObjectMode: true, writableHighWaterMark: 16, readableHighWaterMark: 512 });
    }

    _transform(student, encoding, callback) {
        callback(null, toCsvLine(student));
    }
}

class CsvFileWriter extends Writable {
    constructor(file, context) {
        super({ highWaterMark: 2048 });
        this.context = context;
        this.timer = null;
        this.file = fs.createWriteStream(file);
        this.file.write(CSV_HEADER);
        this.fileClosed = new Promise((resolve) => this.file.once('close', resolve));
        this.file.on('error', (err) => this.destroy(err));
    }

    _write(chunk, encoding, callback) {
        const ok = this.file.write(chunk);
        const stats = this.context.stats;
        stats.written++;
        const finishWrite = () => {
            if (stats.written % SINK_BATCH === 0) {
                this.timer = setTimeout(callback, SINK_DELAY_MS);
            } else {
                callback();
            }
        };
        if (ok) {
            finishWrite();
        } else {
            this.file.once('drain', finishWrite);
        }
    }

    _final(callback) {
        this.file.end(callback);
    }

    _destroy(err, callback) {
        clearTimeout(this.timer);
        this.file.destroy();
        callback(err);
    }
}

function createContext({ logErrors, showProgress }) {
    const stats = { generated: 0, processed: 0, validated: 0, enriched: 0, filtered: 0, written: 0, errors: 0 };
    const progressEvery = (TOTAL * PROGRESS_STEP) / 100;
    const context = {
        stats,
        startedAt: 0,
        backpressure: { events: [], pauses: 0, totalPauseMs: 0, pausedAt: null, pausedOnRecord: 0 },
        logger: {
            validation(id, reason) {
                if (logErrors) appendLog(`Ошибка валидации: id=${id}, ${reason}`);
            },
            stream(name, err) {
                if (logErrors) appendLog(`Ошибка потока ${name}: ${err.message}`);
            },
        },
        reportProgress() {
            if (!showProgress || stats.processed % progressEvery !== 0) return;
            const percent = Math.round((stats.processed / TOTAL) * 100);
            const elapsed = performance.now() - context.startedAt;
            console.log(`[PROGRESS] ${bar(percent)} ${percent}% | ${stats.processed}/${TOTAL} | ${rate(stats.processed, elapsed)} записей/сек`);
        },
    };
    return context;
}

function watchBackpressure(format, sink, context) {
    const state = context.backpressure;
    format.on('pause', () => {
        if (state.pausedAt !== null) return;
        state.pausedAt = performance.now();
        state.pausedOnRecord = context.stats.written;
    });
    sink.on('drain', () => {
        if (state.pausedAt === null) return;
        const duration = Math.round(performance.now() - state.pausedAt);
        state.pauses++;
        state.totalPauseMs += duration;
        if (state.events.length < SHOWN_BACKPRESSURE_EVENTS) {
            state.events.push({ record: state.pausedOnRecord, duration });
        }
        state.pausedAt = null;
    });
}

async function runPipeline({ output, timeoutMs, logErrors, showProgress }) {
    const context = createContext({ logErrors, showProgress });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const streams = {
        source: new StudentSource(context.stats),
        validate: new ValidateTransform(context),
        enrich: null,
        filter: null,
        format: new FormatTransform(),
        sink: new CsvFileWriter(output, context),
    };
    streams.enrich = new EnrichTransform(context);
    streams.filter = new FilterTransform(passesFilter, context);

    for (const [name, stream] of Object.entries(streams)) {
        stream.on('error', (err) => context.logger.stream(name, err));
    }
    watchBackpressure(streams.format, streams.sink, context);

    let outcome = 'ok';
    let failure = null;
    context.startedAt = performance.now();
    try {
        await pipeline(
            streams.source,
            streams.validate,
            streams.enrich,
            streams.filter,
            streams.format,
            streams.sink,
            { signal: controller.signal },
        );
    } catch (err) {
        outcome = err.name === 'AbortError' ? 'timeout' : 'error';
        failure = err;
    } finally {
        clearTimeout(timer);
    }
    const durationMs = performance.now() - context.startedAt;
    await streams.sink.fileClosed;

    return { outcome, failure, durationMs, stats: context.stats, streams, context };
}

async function runAsyncIterator() {
    const enrich = createEnricher();
    const out = fs.createWriteStream(OUTPUT_ASYNC);
    out.write(CSV_HEADER);
    let written = 0;
    let errors = 0;
    const startedAt = performance.now();

    for await (const student of new StudentSource({ generated: 0 })) {
        if (validateStudent(student)) {
            errors++;
            continue;
        }
        const enriched = enrich(student);
        if (!passesFilter(enriched)) continue;
        if (!out.write(toCsvLine(enriched))) await once(out, 'drain');
        written++;
        if (written % SINK_BATCH === 0) await sleep(SINK_DELAY_MS);
    }

    out.end();
    await once(out, 'close');
    return { written, errors, durationMs: performance.now() - startedAt };
}

function printResults(result) {
    const { stats, durationMs } = result;
    title('Результаты');
    console.log(`Всего сгенерировано: ${stats.generated}`);
    console.log(`Прошло валидацию: ${stats.validated}`);
    console.log(`Обогащено: ${stats.enriched}`);
    console.log(`Отфильтровано: ${stats.filtered}`);
    console.log(`Записано в CSV: ${stats.written}`);
    console.log(`Ошибок: ${stats.errors}`);
    console.log(`Время выполнения: ${seconds(durationMs)} сек`);
    console.log(`Средняя скорость: ${rate(stats.processed, durationMs)} записей/сек`);
    console.log(`Файл: ${OUTPUT} (${formatSize(fs.statSync(OUTPUT).size)})`);
}

function printBackpressure(result) {
    const { backpressure } = result.context;
    const { streams } = result;
    title('Демонстрация backpressure');
    console.log(
        'highWaterMark: ' +
        `источник ${streams.source.readableHighWaterMark} объектов, ` +
        `Validate ${streams.validate.writableHighWaterMark}, ` +
        `Enrich ${streams.enrich.writableHighWaterMark}, ` +
        `Filter ${streams.filter.writableHighWaterMark}, ` +
        `Format ${streams.format.writableHighWaterMark} объектов и ${streams.format.readableHighWaterMark} байт, ` +
        `Writable ${streams.sink.writableHighWaterMark} байт`,
    );
    backpressure.events.forEach((event) => {
        console.log(`[BACKPRESSURE] Writable переполнен на ${event.record}-й записи`);
        console.log(`[BACKPRESSURE] Пауза ${event.duration} мс`);
        console.log('[DRAIN] Продолжаем запись');
    });
    console.log(`Всего приостановок: ${backpressure.pauses}, суммарная пауза: ${backpressure.totalPauseMs} мс`);
}

async function demoTimeout() {
    title('Отмена по таймауту');
    console.log(`Запуск с таймаутом ${DEMO_TIMEOUT_MS / 1000} сек...`);
    const result = await runPipeline({
        output: OUTPUT_TIMEOUT,
        timeoutMs: DEMO_TIMEOUT_MS,
        logErrors: false,
        showProgress: false,
    });

    if (result.outcome === 'timeout') {
        console.log('✖ Таймаут! Обработка отменена');
    } else {
        console.log(`Конвейер успел завершиться (${result.outcome})`);
    }
    const allDestroyed = Object.values(result.streams).every((stream) => stream.destroyed);
    console.log(allDestroyed ? '✔ Все потоки корректно закрыты' : '⚠ Часть потоков осталась открытой');
    console.log(result.streams.sink.file.destroyed ? '✔ Ресурсы освобождены (файл закрыт)' : '⚠ Файл остался открытым');
    console.log(`Успело записаться до отмены: ${result.stats.written} записей`);
    fs.rmSync(OUTPUT_TIMEOUT, { force: true });
    appendLog(`Таймаут ${DEMO_TIMEOUT_MS} мс: обработка отменена, записано ${result.stats.written}`);
}

async function demoAsyncIterator(pipelineResult) {
    title('Сравнение с async iterator');
    const asyncResult = await runAsyncIterator();
    console.log(`[ASYNC] Обработано: ${asyncResult.written} записей за ${seconds(asyncResult.durationMs)} сек`);
    console.log(`Скорость: ${rate(TOTAL, asyncResult.durationMs)} записей/сек`);
    console.log(`pipeline(): ${pipelineResult.stats.written} записей за ${seconds(pipelineResult.durationMs)} сек, ` +
        `${rate(TOTAL, pipelineResult.durationMs)} записей/сек`);
    const same = fs.readFileSync(OUTPUT).equals(fs.readFileSync(OUTPUT_ASYNC));
    console.log(`Результаты pipeline() и for await идентичны: ${same ? 'да' : 'нет'}`);
    fs.rmSync(OUTPUT_ASYNC, { force: true });
}

function printFile(file, label, count = 5) {
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    title(`Содержимое ${label}:`);
    lines.slice(0, count).forEach((line) => console.log(line));
    if (lines.length > count) console.log('...');
}

async function main() {
    fs.writeFileSync(ERRORS, '');

    console.log(`Конвейер обработки данных (группа ${GROUP})`);
    console.log(`Источник: ${TOTAL} студентов`);
    console.log(`Фильтр: оценка > ${MIN_GRADE}`);
    console.log('');

    const result = await runPipeline({
        output: OUTPUT,
        timeoutMs: TIMEOUT_MS,
        logErrors: true,
        showProgress: true,
    });

    if (result.outcome !== 'ok') {
        const reason = result.outcome === 'timeout' ? `превышен таймаут ${TIMEOUT_MS / 1000} сек` : result.failure.message;
        console.log(`✖ Конвейер остановлен: ${reason}`);
        process.exitCode = 1;
        return;
    }

    printResults(result);
    printBackpressure(result);
    await demoTimeout();
    await demoAsyncIterator(result);
    printFile(OUTPUT, OUTPUT);
    printFile(ERRORS, ERRORS);
}

main().catch((err) => {
    console.error(`[ERROR] ${err.message}`);
    process.exitCode = 1;
});
