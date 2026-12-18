class TtlCache {
  constructor({ ttlMs = 60000, max = 500 } = {}) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
    this.sets = 0;
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    this.hits += 1;
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key, value, ttlMs = this.ttlMs) {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.max) {
      const oldest = this.store.keys().next().value;
      this.store.delete(oldest);
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    this.sets += 1;
    return value;
  }

  delete(key) {
    return this.store.delete(key);
  }

  invalidatePrefix(prefix) {
    let removed = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear() {
    this.store.clear();
  }

  get size() {
    return this.store.size;
  }

  get stats() {
    const lookups = this.hits + this.misses;
    return {
      size: this.store.size,
      hits: this.hits,
      misses: this.misses,
      sets: this.sets,
      hitRate: lookups === 0 ? 0 : Number((this.hits / lookups).toFixed(3)),
    };
  }
}

module.exports = { TtlCache };
