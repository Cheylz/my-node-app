const { WebSocketServer } = require('ws');

function createHub(port, logger) {
  const wss = new WebSocketServer({ port });
  const clients = new Set();

  wss.on('connection', (socket) => {
    clients.add(socket);
    logger.info(`WebSocket клиент подключен (всего ${clients.size})`);
    socket.send(
      JSON.stringify({ type: 'connected', message: 'Подписка на изменения students' }),
    );
    socket.on('close', () => {
      clients.delete(socket);
      logger.info(`WebSocket клиент отключен (всего ${clients.size})`);
    });
    socket.on('error', () => {
      clients.delete(socket);
    });
  });

  return {
    broadcast(payload) {
      const text = JSON.stringify(payload);
      for (const socket of clients) {
        if (socket.readyState === 1) {
          socket.send(text);
        }
      }
    },
    get clientCount() {
      return clients.size;
    },
    close() {
      for (const socket of clients) {
        socket.terminate();
      }
      return new Promise((resolve) => wss.close(resolve));
    },
  };
}

module.exports = { createHub };
