function createLogger(groupName) {
  const stamp = () => new Date().toISOString();

  return {
    info(message) {
      console.log(`[${stamp()}] [INFO] ${message}`);
    },
    error(message) {
      console.error(`[${stamp()}] [ERROR] ${message}`);
    },
    op(message, durationMs) {
      const timing = durationMs === undefined ? '' : ` (${durationMs.toFixed(1)}ms)`;
      console.log(`[${stamp()}] [${groupName}] ${message}${timing}`);
    },
    request(message) {
      console.log(`[${stamp()}] ${message}`);
    },
  };
}

module.exports = { createLogger };
