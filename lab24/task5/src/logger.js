function createLogger({ format = 'json', serviceName = 'lab24-users-api' } = {}) {
  function write(level, message, meta = {}) {
    if (format === 'silent') {
      return;
    }
    const entry = {
      time: new Date().toISOString(),
      level,
      service: serviceName,
      message,
      ...meta,
    };
    if (format === 'pretty') {
      const line = `[${entry.time}] [${level.toUpperCase()}] ${message}`;
      const extra = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
      const text = `${line}${extra}`;
      if (level === 'error') {
        console.error(text);
      } else {
        console.log(text);
      }
      return;
    }
    const text = JSON.stringify(entry);
    if (level === 'error') {
      console.error(text);
    } else {
      console.log(text);
    }
  }

  return {
    info(message, meta) {
      write('info', message, meta);
    },
    warn(message, meta) {
      write('warn', message, meta);
    },
    error(message, meta) {
      write('error', message, meta);
    },
    service(message, meta) {
      write('info', message, { layer: 'service', ...meta });
    },
    model(message, meta) {
      write('debug', message, { layer: 'model', ...meta });
    },
    auth(message, meta) {
      write('info', message, { layer: 'auth', ...meta });
    },
  };
}

module.exports = { createLogger };
