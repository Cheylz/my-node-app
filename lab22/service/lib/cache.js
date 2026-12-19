const config = require('../config');

class TtlCache {
    constructor(ttlMs) {
        this.ttlMs = ttlMs;
        this.items = new Map();
        this.hits = 0;
        this.misses = 0;
        this.invalidations = 0;
    }

    get(key) {
        const item = this.items.get(key);
        if (item && item.expires > Date.now()) {
            this.hits++;
            return item.value;
        }
        if (item) this.items.delete(key);
        this.misses++;
        return undefined;
    }

    set(key, value) {
        this.items.set(key, { value, expires: Date.now() + this.ttlMs });
    }

    clear() {
        this.items.clear();
        this.invalidations++;
    }

    stats() {
        const total = this.hits + this.misses;
        return {
            ttlSeconds: this.ttlMs / 1000,
            size: this.items.size,
            hits: this.hits,
            misses: this.misses,
            hitRate: total === 0 ? 0 : Math.round((this.hits / total) * 100) / 100,
            invalidations: this.invalidations,
            keys: [...this.items.keys()],
        };
    }
}

module.exports = { TtlCache, cache: new TtlCache(config.cacheTtlMs) };
