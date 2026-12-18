class Metrics {
  constructor() {
    this.startedAt = Date.now();
    this.total = 0;
    this.errors = 0;
    this.totalDurationMs = 0;
    this.routes = new Map();
  }

  record(method, path, status, durationMs) {
    this.total += 1;
    this.totalDurationMs += durationMs;
    if (status >= 400) {
      this.errors += 1;
    }
    const key = `${method} ${path}`;
    const route = this.routes.get(key) || {
      method,
      path,
      count: 0,
      errors: 0,
      totalDurationMs: 0,
    };
    route.count += 1;
    route.totalDurationMs += durationMs;
    if (status >= 400) {
      route.errors += 1;
    }
    this.routes.set(key, route);
  }

  snapshot() {
    const routes = [...this.routes.values()]
      .map((route) => ({
        method: route.method,
        path: route.path,
        count: route.count,
        errors: route.errors,
        avgDurationMs: Number((route.totalDurationMs / route.count).toFixed(2)),
      }))
      .sort((a, b) => b.count - a.count);

    return {
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      requests: {
        total: this.total,
        errors: this.errors,
        avgDurationMs: this.total === 0 ? 0 : Number((this.totalDurationMs / this.total).toFixed(2)),
      },
      routes,
    };
  }
}

module.exports = { Metrics };
