const { Readable, Writable, Transform } = require('stream');
const { pipeline, finished } = require('stream/promises');

const GROUP = '478';
const PREFIX = '[478]';

class UpperCaseTransform extends Transform {
    _transform(chunk, encoding, callback) {
        const before = chunk.toString();
        const after = `${PREFIX} ${before.toUpperCase()}`;
        this.emit('converted', before, after);
        callback(null, after);
    }
}

class JsonParserTransform extends Transform {
    constructor() {
        super({ objectMode: true });
        this.rest = '';
        this.parsed = 0;
        this.invalid = 0;
    }

    parseLine(line) {
        const text = line.trim();
        if (text === '') return;
        try {
            this.push(JSON.parse(text));
            this.parsed++;
        } catch (err) {
            this.invalid++;
            this.emit('invalid', text);
        }
    }

    _transform(chunk, encoding, callback) {
        const parts = (this.rest + chunk.toString()).split('\n');
        this.rest = parts.pop();
        parts.forEach((line) => this.parseLine(line));
        callback();
    }

    _flush(callback) {
        this.parseLine(this.rest);
        callback();
    }
}

class FilterTransform extends Transform {
    constructor(predicate, options = {}) {
        super(options);
        this.predicate = predicate;
        this.passed = 0;
        this.dropped = 0;
    }

    _transform(chunk, encoding, callback) {
        const value = this.writableObjectMode ? chunk : chunk.toString();
        if (this.predicate(value)) {
            this.passed++;
            this.emit('passed', value);
            callback(null, chunk);
        } else {
            this.dropped++;
            this.emit('dropped', value);
            callback();
        }
    }
}

class LineSource extends Readable {
    constructor(lines, delay) {
        super();
        this.lines = lines;
        this.delay = delay;
        this.index = 0;
    }

    _read() {
        setTimeout(() => {
            if (this.index < this.lines.length) {
                const line = this.lines[this.index++];
                this.emit('line', line, this.index);
                this.push(line);
            } else {
                this.push(null);
            }
        }, this.delay);
    }
}

const title = (text) => console.log(`\n${text}`);

function formatObject(object) {
    const fields = Object.entries(object).map(([key, value]) => {
        return `${key}: ${typeof value === 'string' ? `"${value}"` : value}`;
    });
    return `{ ${fields.join(', ')} }`;
}

function objectPrinter(label) {
    return new Writable({
        objectMode: true,
        write(object, encoding, callback) {
            console.log(`[${label}] ${formatObject(object)}`);
            callback();
        },
    });
}

async function demoUpperCase() {
    title('Демонстрация Transform-потока (UpperCaseTransform)');
    const upper = new UpperCaseTransform();
    upper.on('converted', (before, after) => {
        console.log(`Вход: "${before}"`);
        console.log(`Выход: "${after}"`);
    });
    upper.resume();
    upper.write('группа 478');
    upper.write('студент иванов');
    upper.end();
    await finished(upper);
}

async function demoJsonParser() {
    title('Демонстрация JsonParserTransform');
    const text = [
        '{"id": 1, "name": "Иван", "group": "478"}',
        '{"id": 2, "name": "Мария", "group": "478"}',
        'это не JSON',
        '{"id": 3, "name": "Петр", "group": "478"}',
    ].join('\n') + '\n';

    const parser = new JsonParserTransform();
    parser.on('invalid', (line) => console.log(`[INVALID] Строка не является JSON: "${line}"`));

    console.log('Текст приходит двумя кусками, разрез проходит внутри строки');
    const cut = 70;
    const done = pipeline(parser, objectPrinter('OBJECT'));
    parser.write(text.slice(0, cut));
    parser.write(text.slice(cut));
    parser.end();
    await done;
    console.log(`Разобрано объектов: ${parser.parsed}, некорректных строк: ${parser.invalid}`);
}

async function demoObjectMode() {
    title('Демонстрация Object Mode и FilterTransform');
    const students = [
        { id: 1, name: 'Иван', group: '478' },
        { id: 2, name: 'Мария', group: '478' },
        { id: 3, name: 'Петр', group: '478' },
    ];

    console.log('Источник генерирует объекты:');
    students.forEach((student) => console.log(`[OBJECT] ${formatObject(student)}`));

    console.log(`После фильтрации (только ${GROUP}):`);
    const filter = new FilterTransform((student) => student.group === GROUP, { objectMode: true });
    await pipeline(Readable.from(students), filter, objectPrinter('OBJECT'));
    console.log(`Прошло фильтр: ${filter.passed}, отброшено: ${filter.dropped}`);
}

async function* failingSource() {
    yield 'Данные 1';
    yield 'Данные 2';
    throw new Error('сбой источника данных');
}

async function demoAsyncIterator() {
    title('Демонстрация async iterator');
    let number = 0;
    for await (const chunk of Readable.from(['Данные 1', 'Данные 2', 'Данные 3'])) {
        number++;
        console.log(`[ASYNC] Получен чанк ${number}: "${chunk}"`);
    }
    console.log('[ASYNC] Поток завершён');

    console.log('Тот же источник через pipe():');
    await new Promise((resolve) => {
        Readable.from(['Данные 1', 'Данные 2', 'Данные 3'])
            .pipe(new Writable({
                objectMode: true,
                write(chunk, encoding, callback) {
                    console.log(`[PIPE] Получен: "${chunk}"`);
                    callback();
                },
            }))
            .on('finish', resolve);
    });

    console.log('Ошибка в источнике при чтении через for await:');
    try {
        for await (const chunk of Readable.from(failingSource())) {
            console.log(`[ASYNC] Получен: "${chunk}"`);
        }
    } catch (err) {
        console.log(`[ASYNC] Ошибка перехвачена обычным try/catch: ${err.message}`);
    }
    console.log('С pipe() ошибку нужно ловить отдельным слушателем error на каждом потоке');
}

async function demoChain() {
    title('Цепочка Transform');
    console.log('Читаем → UpperCase → Filter → Записываем');

    const lines = [];
    for (let i = 1; i <= 10; i++) {
        const group = [3, 6, 9].includes(i) ? '478' : '478';
        lines.push(`студент ${i} ${group}`);
    }

    const source = new LineSource(lines, 40);
    const upper = new UpperCaseTransform();
    const filter = new FilterTransform((line) => line.includes('478'));
    let written = 0;
    const sink = new Writable({
        write(chunk, encoding, callback) {
            written++;
            console.log(`    Записано: "${chunk.toString()}"`);
            callback();
        },
    });

    source.on('line', (line, number) => console.log(`[${number}] Читаем: "${line}"`));
    upper.on('converted', (before, after) => console.log(`    UpperCase: "${after}"`));
    filter.on('passed', () => console.log('    Filter: пропущено'));
    filter.on('dropped', () => console.log('    Filter: отброшено'));

    await pipeline(source, upper, filter, sink);
    console.log(`✔ Обработано ${lines.length} строк, отфильтровано ${filter.passed}, отброшено ${filter.dropped}`);
    console.log(`Записано в приёмник: ${written}`);
}

async function main() {
    await demoUpperCase();
    await demoJsonParser();
    await demoObjectMode();
    await demoAsyncIterator();
    await demoChain();
}

main().catch((err) => {
    console.error(`[ERROR] ${err.message}`);
    process.exitCode = 1;
});
