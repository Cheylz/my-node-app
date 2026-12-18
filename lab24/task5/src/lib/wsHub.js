const { WebSocketServer } = require('ws');

class WsHub {
  constructor({ port, logger, authorize = null }) {
    this.port = port;
    this.logger = logger;
    this.authorize = authorize;
    this.wss = null;
    this.clients = new Set();
  }

  start() {
    if (this.wss) {
      return Promise.resolve(this.port);
    }
    return new Promise((resolve, reject) => {
      const options = { port: this.port };
      if (this.authorize) {
        options.verifyClient = (info, done) => {
          try {
            const url = new URL(info.req.url, 'http://localhost');
            const header = info.req.headers.authorization || '';
            const token = url.searchParams.get('token') || header.replace(/^Bearer\s+/i, '');
            this.authorize(token);
            done(true);
          } catch {
            done(false, 401, 'Unauthorized');
          }
        };
      }
      const wss = new WebSocketServer(options);
      this.wss = wss;
      wss.once('error', reject);
      wss.once('listening', () => {
        wss.removeListener('error', reject);
        this.port = wss.address().port;
        this.logger.info(`WebSocket-сервер на порту ${this.port}`);
        resolve(this.port);
      });
      wss.on('connection', (socket) => {
        this.clients.add(socket);
        socket.on('close', () => this.clients.delete(socket));
        socket.on('error', () => this.clients.delete(socket));
        if (socket.readyState === 1) {
          socket.send(
            JSON.stringify({
              event: 'connected',
              message: 'WebSocket подключен',
              timestamp: new Date().toISOString(),
            }),
          );
        }
      });
    });
  }

  broadcast(event, data) {
    const message = JSON.stringify({
      event,
      data,
      timestamp: new Date().toISOString(),
    });
    let delivered = 0;
    for (const client of this.clients) {
      if (client.readyState === 1) {
        client.send(message);
        delivered += 1;
      }
    }
    this.logger.info(`WS broadcast: ${event} (клиентов: ${delivered})`);
    return delivered;
  }

  async stop() {
    for (const client of this.clients) {
      client.terminate();
    }
    this.clients.clear();
    if (this.wss) {
      const wss = this.wss;
      this.wss = null;
      await new Promise((resolve) => wss.close(() => resolve()));
    }
  }
}

module.exports = WsHub;
