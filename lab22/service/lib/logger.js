const config = require('../config');

const pad = (n) => String(n).padStart(2, '0');

function timestamp(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function log(message) {
    console.log(`[${timestamp()}] [${config.group}] ${message}`);
}

function info(message) {
    console.log(`[INFO] ${message}`);
}

function error(message) {
    console.error(`[ERROR] ${message}`);
}

module.exports = { log, info, error, timestamp };
