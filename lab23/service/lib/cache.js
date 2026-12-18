class MemoryCache {
  constructor(ttlMs) {
    this.ttlMs = ttlMs;
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
    this.invalidations = 0;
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
    return entry.value;
  }

  set(key, value) {
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  clear() {
    if (this.store.size > 0) {
      this.invalidations += 1;
    }
    this.store.clear();
  }

  stats() {
    return {
      entries: this.store.size,
      ttlMs: this.ttlMs,
      hits: this.hits,
      misses: this.misses,
      invalidations: this.invalidations,
    };
  }
}

module.exports = { MemoryCache };
