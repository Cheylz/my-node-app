function escapeLabel(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

class Metrics {
  constructor() {
    this.startedAt = Date.now();
    this.total = 0;
    this.errors = 0;
    this.totalDurationSeconds = 0;
    this.counters = new Map();
    this.durations = new Map();
  }

  record(method, route, status, durationSeconds) {
    this.total += 1;
    this.totalDurationSeconds += durationSeconds;
    if (status >= 400) {
      this.errors += 1;
    }

    const counterKey = `${method}|${route}|${status}`;
    const counter = this.counters.get(counterKey) || { method, route, status, count: 0 };
    counter.count += 1;
    this.counters.set(counterKey, counter);

    const durationKey = `${method}|${route}`;
    const duration = this.durations.get(durationKey) || {
      method,
      route,
      count: 0,
      sum: 0,
      max: 0,
    };
    duration.count += 1;
    duration.sum += durationSeconds;
    duration.max = Math.max(duration.max, durationSeconds);
    this.durations.set(durationKey, duration);
  }

  snapshot() {
    const routes = [...this.durations.values()]
      .map((duration) => ({
        method: duration.method,
        path: duration.route,
        count: duration.count,
        avgDurationMs: Number(((duration.sum / duration.count) * 1000).toFixed(2)),
        maxDurationMs: Number((duration.max * 1000).toFixed(2)),
      }))
      .sort((a, b) => b.count - a.count);

    return {
      uptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      requests: {
        total: this.total,
        errors: this.errors,
        avgDurationMs:
          this.total === 0
            ? 0
            : Number(((this.totalDurationSeconds / this.total) * 1000).toFixed(2)),
      },
      routes,
    };
  }

  prometheus() {
    const lines = [
      '# HELP http_requests_total Total HTTP requests',
      '# TYPE http_requests_total counter',
    ];

    for (const counter of this.counters.values()) {
      lines.push(
        `http_requests_total{method="${escapeLabel(counter.method)}",path="${escapeLabel(counter.route)}",status="${counter.status}"} ${counter.count}`,
      );
    }

    lines.push(
      '# HELP http_request_duration_seconds HTTP request duration in seconds',
      '# TYPE http_request_duration_seconds summary',
    );

    for (const duration of this.durations.values()) {
      const labels = `method="${escapeLabel(duration.method)}",path="${escapeLabel(duration.route)}"`;
      lines.push(`http_request_duration_seconds_sum{${labels}} ${duration.sum.toFixed(6)}`);
      lines.push(`http_request_duration_seconds_count{${labels}} ${duration.count}`);
      lines.push(`http_request_duration_seconds_max{${labels}} ${duration.max.toFixed(6)}`);
    }

    const memory = process.memoryUsage();
    lines.push(
      '# HELP process_start_time_seconds Start time of the process since unix epoch in seconds',
      '# TYPE process_start_time_seconds gauge',
      `process_start_time_seconds ${Math.floor(this.startedAt / 1000)}`,
      '# HELP process_resident_memory_bytes Resident memory size in bytes',
      '# TYPE process_resident_memory_bytes gauge',
      `process_resident_memory_bytes ${memory.rss}`,
      '# HELP process_heap_bytes Heap used in bytes',
      '# TYPE process_heap_bytes gauge',
      `process_heap_bytes ${memory.heapUsed}`,
      '# HELP app_uptime_seconds Application uptime in seconds',
      '# TYPE app_uptime_seconds gauge',
      `app_uptime_seconds ${Math.round((Date.now() - this.startedAt) / 1000)}`,
    );

    return `${lines.join('\n')}\n`;
  }
}

module.exports = { Metrics };
