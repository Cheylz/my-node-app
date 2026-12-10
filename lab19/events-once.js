
const EventEmitter = require('events');

const GROUP = '478';

function times(n) {
    const last = n % 10;
    const last2 = n % 100;
    if (last === 1 && last2 !== 11) return `${n} раз`;
    if (last >= 2 && last <= 4 && (last2 < 12 || last2 > 14)) return `${n} раза`;
    return `${n} раз`;
}

console.log('Сравнение on и once');

const emitter = new EventEmitter();
let onCalls = 0;
let onceCalls = 0;

emitter.on('tick', (n) => {       
    onCalls++;
    console.log(`[tick #${n}] on-слушатель`);
});

emitter.once('tick', (n) => {        
    onceCalls++;
    console.log(`[tick #${n}] once-слушатель`);
});

emitter.emit('tick', 1);
emitter.emit('tick', 2);
emitter.emit('tick', 3);

console.log(`on-слушатель вызван: ${times(onCalls)}`);
console.log(`once-слушатель вызван: ${times(onceCalls)}`);


console.log('\naddListener (синоним on)');
const e2 = new EventEmitter();
e2.addListener('hello', () => console.log('[hello] слушатель, добавленный через addListener'));
e2.emit('hello');
console.log(`emitter.addListener === emitter.on: ${EventEmitter.prototype.addListener === EventEmitter.prototype.on}`);

console.log('\nУправление подписками');

const bus = new EventEmitter();

function listenerA() { console.log('A'); }
function listenerB() { console.log('B'); }
function listenerC() { console.log('C'); }

bus.on('data', listenerA);
bus.on('data', listenerB);
bus.on('data', listenerC);

console.log(`Слушателей до удаления: ${bus.listenerCount('data')}`);           
console.log(`listeners('data'): [${bus.listeners('data').map((fn) => fn.name).join(', ')}]`);

bus.removeListener('data', listenerB);                                          
console.log(`Слушателей после удаления одного: ${bus.listenerCount('data')}`);  
console.log(`listeners('data'): [${bus.listeners('data').map((fn) => fn.name).join(', ')}]`);

bus.removeAllListeners('data');                                                 
console.log(`Слушателей после removeAllListeners: ${bus.listenerCount('data')}`); 

console.log('\n=== Порядок вызова ===');

const order = new EventEmitter();

order.on('run', () => console.log(`1. Первый слушатель (группа ${GROUP})`));
order.on('run', () => console.log('2. Второй слушатель'));
order.on('run', () => console.log('3. Третий слушатель'));

order.emit('run');

console.log('\nprependListener');
order.prependListener('run', () => console.log('0. Добавлен через prependListener, вызван первым'));
order.emit('run');
