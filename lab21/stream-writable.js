const { Writable } = require('stream');

const GROUP = '478';
const STUDENT = '[Мандрыкин Никита]';
const WRITE_DELAY_MS = 150;

function plural(n, one, few, many) {
    const last = n % 10;
    const last2 = n % 100;
    if (last === 1 && last2 !== 11) return one;
    if (last >= 2 && last <= 4 && (last2 < 12 || last2 > 14)) return few;
    return many;
}

class SlowWritable extends Writable {
    constructor(options) {
        super(options);
        this.written = 0;
    }

    _write(chunk, encoding, callback) {
        console.log(`[WRITE] ${chunk.toString()}`);
        this.written++;
        setTimeout(callback, WRITE_DELAY_MS);
    }
}

const writable = new SlowWritable({ highWaterMark: 16 });

const messages = [
    'Старт',
    `Группа: ${GROUP}`,
    `Студент: ${STUDENT}`,
    'Лабораторная работа: №21',
    'Ок',
    'Тема: Потоки в Node.js',
    'Конец',
];

let index = 0;

function writeNext() {
    while (index < messages.length) {
        const ok = writable.write(messages[index++]);
        const buffered = `в буфере ${writable.writableLength} из ${writable.writableHighWaterMark} байт`;
        if (ok) {
            console.log(`write() вернул: true (${buffered})`);
        } else {
            console.log(`write() вернул: false ← буфер переполнен! (${buffered})`);
            writable.once('drain', () => {
                console.log('[DRAIN] Буфер освобождён, продолжаем запись');
                writeNext();
            });
            return;
        }
    }
    writable.end();
}

writable.on('finish', () => {
    console.log('[FINISH] Все данные записаны');
    console.log(`Всего записано: ${writable.written} ${plural(writable.written, 'чанк', 'чанка', 'чанков')}`);
});

writable.on('error', (err) => {
    console.error(`[ERROR] ${err.message}`);
});

console.log('Демонстрация Writable-потока');
writeNext();
