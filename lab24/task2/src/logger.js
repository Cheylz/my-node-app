function createLogger(prefix = 'INFO') {
  const stamp = () => new Date().toISOString();

  return {
    info(message) {
      console.log(`[${stamp()}] [${prefix}] ${message}`);
    },
    error(message) {
      console.error(`[${stamp()}] [ERROR] ${message}`);
    },
    service(message) {
      console.log(`[${stamp()}] [SERVICE] ${message}`);
    },
    model(message) {
      console.log(`[${stamp()}] [MODEL] ${message}`);
    },
    auth(message) {
      console.log(`[${stamp()}] [AUTH] ${message}`);
    },
  };
}

module.exports = { createLogger };
