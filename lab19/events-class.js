
const EventEmitter = require('events');

const GROUP = '478';

class DatabaseConnection extends EventEmitter {
    constructor(name = 'students_db') {
        super();
        this.name = name;
        this.connected = false;
    }

    connect() {
        this.emit('connecting', this.name);
        this.connected = true;
        this.emit('connect', this.name);
        return this;
    }

    query(sql) {
        if (!this.connected) {
            return this.error('Нет соединения с БД');
        }
        let result;
        if (/^\s*SELECT/i.test(sql)) {
            result = '50 записей';
        } else if (/^\s*INSERT/i.test(sql)) {
            result = '1 запись добавлена';
        } else {
            result = 'выполнено';
        }
        this.emit('query', sql, result);
        return this;
    }

    close() {
        this.emit('closing');
        this.connected = false;
        this.emit('close');
        return this;
    }

    error(message) {
        this.emit('error', new Error(message));
        return this;
    }
}

console.log(`DatabaseConnection (группа ${GROUP})`);

const db = new DatabaseConnection();

db.on('connecting', () => console.log('[EVENT] Подключение к БД...'));
db.on('connect', () => console.log('[EVENT] Соединение установлено'));
db.on('query', (sql, result) => {
    console.log(`[EVENT] Выполнение запроса: ${sql}`);
    console.log(`[EVENT] Результат: ${result}`);
});
db.on('closing', () => console.log('[EVENT] Закрытие соединения'));
db.on('close', () => console.log('[EVENT] Соединение закрыто'));
db.on('error', (err) => console.log(`[EVENT] Ошибка [${GROUP}]: ${err.message}`));

db.connect();
db.query('SELECT * FROM students');
db.query('INSERT INTO students');
db.close();

console.log('\nДемонстрация ошибки');

db.error('Connection timeout');

console.log('\n Без слушателя error');
const bad = new DatabaseConnection();

if (process.argv.includes('--crash')) {
    console.log('Сейчас процесс упадёт с исключением...');
    bad.error('Connection timeout'); 
} else {
    try {
        bad.error('Connection timeout');
    } catch (err) {
        console.log(`Выброшено исключение: ${err.message}`);
        console.log('(без слушателя error процесс упал бы; для реального падения: node events-class.js --crash)');
    }
}
