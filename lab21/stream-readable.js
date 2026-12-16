const { Readable } = require('stream');

const GROUP = '478';
const STUDENT = '[Мандрыкин Никита]';
const DELAY_MS = 300;

class GroupReadable extends Readable {
    constructor(options) {
        super(options);
        this.lines = [
            `Группа: ${GROUP}`,
            `Студент: ${STUDENT}`,
            'Лабораторная работа: №21',
            'Тема: Потоки в Node.js',
        ];
        this.index = 0;
    }

    _read() {
        setTimeout(() => {
            if (this.index < this.lines.length) {
                this.push(this.lines[this.index++]);
            } else {
                this.push(null);
            }
        }, DELAY_MS);
    }
}

const readable = new GroupReadable({ encoding: 'utf8' });
let chunks = 0;
let bytes = 0;

console.log('Демонстрация Readable-потока');

readable.on('data', (chunk) => {
    chunks++;
    bytes += Buffer.byteLength(chunk);
    console.log(`[CHUNK ${chunks}] ${chunk}`);
});

readable.on('end', () => {
    console.log('[END] Поток завершён');
    console.log(`Всего получено чанков: ${chunks}`);
    console.log(`Общий размер данных: ${bytes} байт`);
});

readable.on('error', (err) => {
    console.error(`[ERROR] ${err.message}`);
});
