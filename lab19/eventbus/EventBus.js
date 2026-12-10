
const EventEmitter = require('events');

class EventBus extends EventEmitter {
    constructor({ group = 'ББМО-01-23' } = {}) {
        super();
        this.group = group;
        this._handlers = new Map();   // событие -> [{ listener, priority, once, seq }]
        this._anyHandlers = [];       // wildcard-слушатели (onAny)
        this._seq = 0;                // порядок добавления (для одинаковых приоритетов)
        this._stats = {
            total: 0,                 // всего событий
            events: new Map(),        // событие -> число вызовов
            errors: new Map(),        // событие -> число ошибок в слушателях
            lastCall: new Map(),      // событие -> время последнего вызова
        };
    }

    on(event, listener, priority = 0) {
        return this._add(event, listener, priority, false);
    }

    addListener(event, listener, priority = 0) {
        return this.on(event, listener, priority);
    }

    once(event, listener, priority = 0) {
        return this._add(event, listener, priority, true);
    }

    onAny(listener) {
        if (typeof listener !== 'function') throw new TypeError('listener должен быть функцией');
        this._anyHandlers.push(listener);
        return this;
    }

    offAny(listener) {
        const i = this._anyHandlers.indexOf(listener);
        if (i !== -1) this._anyHandlers.splice(i, 1);
        return this;
    }

    off(event, listener) {
        const list = this._handlers.get(event);
        if (!list) return this;
        const i = list.findIndex((h) => h.listener === listener);
        if (i !== -1) list.splice(i, 1);
        if (list.length === 0) this._handlers.delete(event);
        return this;
    }

    removeListener(event, listener) {
        return this.off(event, listener);
    }

    removeAllListeners(event) {
        if (event === undefined) {
            this._handlers.clear();
            this._anyHandlers = [];
        } else {
            this._handlers.delete(event);
        }
        return this;
    }

    _add(event, listener, priority, once) {
        if (typeof listener !== 'function') throw new TypeError('listener должен быть функцией');
        const list = this._handlers.get(event) || [];
        const entry = { listener, priority, once, seq: this._seq++ };

        let i = list.length;
        while (i > 0 && list[i - 1].priority < priority) i--;
        list.splice(i, 0, entry);

        this._handlers.set(event, list);
        return this;
    }


    listenerCount(event) {
        return (this._handlers.get(event) || []).length;
    }

    listeners(event) {
        return (this._handlers.get(event) || []).map((h) => h.listener);
    }

    eventNames() {
        return [...this._handlers.keys()];
    }

    emit(event, ...args) {
        return this._dispatch(event, args, true);
    }

    _dispatch(event, args, count) {
        const handlers = [...(this._handlers.get(event) || [])];

        if (event === 'error' && handlers.length === 0) {
            const err = args[0];
            throw err instanceof Error ? err : new Error(`Необработанное событие error: ${err}`);
        }

        if (count) this._record(event);

        for (const listener of [...this._anyHandlers]) {
            this._invoke(event, () => listener(event, ...args));
        }

        for (const entry of handlers) {
            if (entry.once) this._removeEntry(event, entry);   
            this._invoke(event, () => entry.listener.apply(this, args));
        }

        return handlers.length > 0 || this._anyHandlers.length > 0;
    }

    _removeEntry(event, entry) {
        const list = this._handlers.get(event);
        if (!list) return;
        const i = list.indexOf(entry);
        if (i !== -1) list.splice(i, 1);
        if (list.length === 0) this._handlers.delete(event);
    }

    _invoke(event, fn) {
        try {
            const result = fn();
            if (result && typeof result.catch === 'function') {   
                result.catch((err) => this._onListenerError(event, err));
            }
        } catch (err) {
            this._onListenerError(event, err);
        }
    }

    _onListenerError(event, err) {
        this._stats.errors.set(event, (this._stats.errors.get(event) || 0) + 1);

        if (event === 'error') {
            console.error(`[ERROR] [${this.group}] Ошибка в слушателе "error": ${err.message}`);
            return;
        }
        if (this.listenerCount('error') > 0) {
            this._dispatch('error', [err, { event }], false);
        } else {
            console.error(`[ERROR] [${this.group}] Ошибка в слушателе "${event}": ${err.message}`);
        }
    }


    _record(event) {
        this._stats.total++;
        this._stats.events.set(event, (this._stats.events.get(event) || 0) + 1);
        this._stats.lastCall.set(event, new Date());
    }

    getMetrics() {
        const events = {};
        for (const [name, n] of this._stats.events) events[name] = n;

        const errors = {};
        for (const [name, n] of this._stats.errors) errors[name] = n;

        const lastCall = {};
        for (const [name, d] of this._stats.lastCall) lastCall[name] = d.toISOString();

        const listeners = {};
        for (const [name, list] of this._handlers) listeners[name] = list.length;

        return {
            group: this.group,
            events,
            total: this._stats.total,
            errors,
            lastCall,
            listeners,
        };
    }
}

module.exports = EventBus;
