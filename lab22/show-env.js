const fs = require('fs');
const path = require('path');
const { printAuthor } = require('./lib/author');

const file = path.join(__dirname, '.env');

if (!fs.existsSync(file)) {
    console.error('Файл .env не найден: скопируйте .env.example в .env');
    process.exit(1);
}

printAuthor();
console.log('Содержимое .env (пароль скрыт)');
for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line.trim() === '') continue;
    console.log(/^\s*DB_PASSWORD\s*=/.test(line) ? 'DB_PASSWORD=********' : line);
}
