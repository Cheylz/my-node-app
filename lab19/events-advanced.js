
const EventEmitter = require('events');

const GROUP = '478';
const PREFIX = '[478]';

class PluginManager extends EventEmitter {
    constructor() {
        super();
        this.plugins = new Map();

        this.on('newListener', (event) => {
            if (event === 'newListener' || event === 'removeListener') return; 
            console.log(`[newListener] Добавлен слушатель "${event}"`);
        });

        
        this.on('removeListener', (event) => {
            console.log(`[removeListener] Удалён слушатель "${event}"`);
        });
    }

    
    register(plugin) {
        for (const [event, handler] of Object.entries(plugin.handlers)) {
            this.on(event, handler);
        }
        this.plugins.set(plugin.name, plugin);
        this.emit('plugin:registered', plugin.name);
    }

    unregister(name) {
        const plugin = this.plugins.get(name);
        if (!plugin) return false;
        for (const [event, handler] of Object.entries(plugin.handlers)) {
            this.removeListener(event, handler);
        }
        this.plugins.delete(name);
        this.emit('plugin:removed', name);
        return true;
    }
}

console.log(' Система плагинов ');

const manager = new PluginManager();

manager.on('plugin:registered', (name) => console.log(`[PLUGIN] Зарегистрирован: ${name}`));
manager.on('plugin:removed', (name) => console.log(`[PLUGIN] Удалён: ${name}`));

const loggerPlugin = {
    name: 'LoggerPlugin',
    handlers: { log: (msg) => console.log(`  [LoggerPlugin] ${msg}`) },
};
const alertPlugin = {
    name: 'AlertPlugin',
    handlers: { alert: (msg) => console.log(`  [AlertPlugin] ВНИМАНИЕ: ${msg}`) },
};

manager.register(loggerPlugin);
manager.register(alertPlugin);

manager.emit('log', 'Приложение запущено');
manager.emit('alert', 'Тестовое оповещение');

manager.unregister('LoggerPlugin');
console.log(`После удаления плагина, emit('log') вернул: ${manager.emit('log', 'уже никто не слушает')}`);

console.log('\n=== Демонстрация утечки ===');
console.log('(Node предупредит о возможной утечке, когда на одно событие больше 10 слушателей)');

const leaky = new EventEmitter();
for (let i = 0; i < 10; i++) {
    leaky.on('data', () => {});
}
console.log(`Слушателей до: ${leaky.listenerCount('data')}`);

const handlers = [];
for (let i = 0; i < 1000; i++) {
    const h = () => {};
    handlers.push(h);
    leaky.on('data', h);
}
console.log(`Слушателей после добавления 1000: ${leaky.listenerCount('data')}`);

for (const h of handlers) {
    leaky.removeListener('data', h);
}
console.log(`Слушателей после removeListener для 1000 добавленных: ${leaky.listenerCount('data')}`);

leaky.removeAllListeners('data');
console.log(`Слушателей после removeAllListeners: ${leaky.listenerCount('data')}`);

console.log('\nАсинхронные слушатели');

const asyncEmitter = new EventEmitter({ captureRejections: true });

asyncEmitter.on('task', async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
    console.log(`${PREFIX} async-слушатель завершён через 100ms`);
});

asyncEmitter.on('task', () => {
    setImmediate(() => console.log(`${PREFIX} setImmediate-слушатель выполнен после текущего кода`));
});

asyncEmitter.on('failing', async () => {
    throw new Error('ошибка внутри async-слушателя');
});
asyncEmitter.on('error', (err) => console.log(`${PREFIX} error (из async-слушателя): ${err.message}`));

asyncEmitter.emit('task');
console.log(`${PREFIX} emit вызван (не ждёт async-слушатель)`);

asyncEmitter.emit('failing');
