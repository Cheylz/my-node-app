
const os = require('os');
const http = require('http');
const EventBus = require('./eventbus/EventBus');

const GROUP = '478';
const PORT = process.env.PORT || 3000;
const NO_SERVER = process.argv.includes('--no-server');

function plural(n, one, few, many) {
    const last = n % 10;
    const last2 = n % 100;
    if (last === 1 && last2 !== 11) return one;
    if (last >= 2 && last <= 4 && (last2 < 12 || last2 > 14)) return few;
    return many;
}

const nextTick = () => new Promise((resolve) => setImmediate(resolve));

async function main() {
    const bus = new EventBus({ group: GROUP });

    console.log(`EventBus (группа ${GROUP}) `);

    console.log('--- Приоритеты ---');
    bus.on('priority', () => console.log('[priority 0] Низкий приоритет'));             
    bus.on('priority', () => console.log('[priority 10] Высокий приоритет'), 10);
    bus.on('priority', () => console.log('[priority 5] Средний приоритет'), 5);
    bus.on('priority', () => console.log('[priority 5] Средний, добавлен позже (порядок добавления)'), 5);
    bus.emit('priority');

    console.log('--- Wildcard ---');
    const logger = (event, ...args) => {
        console.log(`[onAny] Событие "${event}" с аргументами: ${JSON.stringify(args)}`);
    };
    bus.onAny(logger);
    bus.on('greet', (name) => console.log(`[greet] Привет, ${name}!`));

    bus.emit('greet', 'Иван');
    bus.emit('info', GROUP);
    bus.emit('greet', 'Мария');
    bus.offAny(logger);                      

    
    console.log('Once-кэш');
    let onceCalls = 0;
    bus.once('tick', () => { onceCalls++; });
    bus.on('tick', (n) => console.log(`[tick] Вызов ${n}`));

    bus.emit('tick', 1);
    bus.emit('tick', 2);
    bus.emit('tick', 3);
    console.log(`once-слушатель вызван: ${onceCalls} ${plural(onceCalls, 'раз', 'раза', 'раз')}`);

    console.log('Обработка ошибок');

    bus.on('error', (err, ctx) => {
        console.log(`[ERROR] [${GROUP}] Ошибка в слушателе "${ctx.event}": ${err.message}`);
    }, 100);

    let testCalls = 0;
    bus.on('test', () => {
        testCalls++;
        if (testCalls === 1) throw new Error('синхронная ошибка слушателя');
    });
    bus.on('test', () => console.log(`[test] Второй слушатель сработал (вызов ${testCalls})`));

    bus.emit('test');
    bus.emit('test');

    bus.on('test2', async () => { throw new Error('ошибка в async-слушателе'); });
    bus.emit('test2');
    await nextTick();

    bus.on('test3', () => {
        try {
            JSON.parse('{ сломанный json');
        } catch (err) {
            console.log(`[test3] try/catch внутри слушателя: ${err.name}`);
        }
    });
    bus.emit('test3');

    console.log('--- Метрики ---');
    const metrics = bus.getMetrics();
    for (const [name, count] of Object.entries(metrics.events)) {
        const errs = metrics.errors[name];
        const errText = errs ? ` (${errs} ${plural(errs, 'ошибка', 'ошибки', 'ошибок')})` : '';
        console.log(`${name}: ${count} ${plural(count, 'вызов', 'вызова', 'вызовов')}${errText}`);
    }
    console.log(`Всего событий: ${metrics.total}`);

    console.log(' Интеграция с os и http');

    bus.on('system:stats', (stats) => {
        console.log(`[os] RAM свободно: ${stats.freePercent}% | ядер: ${stats.cpus} | load: ${stats.load} | uptime: ${stats.uptime} сек`);
    });

    const emitSystemStats = () => {
        const freePercent = ((os.freemem() / os.totalmem()) * 100).toFixed(1);
        bus.emit('system:stats', {
            freePercent,
            cpus: os.cpus().length,
            load: os.loadavg().map((x) => x.toFixed(2)).join('/'),
            uptime: Math.round(os.uptime()),
        });
    };
    emitSystemStats();

    if (NO_SERVER) {
        console.log('(запущено с --no-server: HTTP-сервер не стартует)');
        return;
    }

    bus.on('request', (method, url) => console.log(`[http] ${method} ${url}`));

    const server = http.createServer((req, res) => {
        bus.emit('request', req.method, req.url);

        if (req.method === 'GET' && req.url === '/metrics') {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(bus.getMetrics(), null, 2));
        } else if (req.method === 'GET' && req.url === '/') {
            res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end(`EventBus работает (группа ${GROUP}). Метрики: GET /metrics\n`);
        } else {
            res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: 'Не найдено', status: 404 }));
        }
    });

    server.listen(PORT, () => {
        console.log(`Сервер запущен: http://localhost:${PORT}  (GET /metrics). Ctrl+C для выхода.`);
    });

    setInterval(emitSystemStats, 5000);
}

main();
