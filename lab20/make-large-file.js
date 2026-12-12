
const fs = require('fs');
const path = require('path');

const target = path.join(__dirname, 'large-file.json');
const payload = { message: 'x'.repeat(2 * 1024 * 1024) };
fs.writeFileSync(target, JSON.stringify(payload));
console.log(`Создан ${target} (${(fs.statSync(target).size / 1024 / 1024).toFixed(2)} МБ)`);
