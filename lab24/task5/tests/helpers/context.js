const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const WebSocket = require('ws');
const { MongoClient } = require('mongodb');
const { startMemoryMongo } = require('../../../lib/mongo');
const User = require('../../src/models/user');
const { createApplication } = require('../../src/application');
const { createLogger } = require('../../src/logger');
const { buildSeedDocuments } = require('../../src/seed');
const { startUserChangeStream } = require('../../src/lib/changeStream');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createTestContext({ seed = true, seedCount = 6, overrides = {} } = {}) {
  const memory = await startMemoryMongo();
  const client = new MongoClient(memory.uri);
  await client.connect();
  const dbName = `bbmo_test_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const db = client.db(dbName);
  const logger = createLogger({ format: 'silent' });
  User.useDatabase(db, logger, client);
  await User.ensureIndexes(db);

  if (seed) {
    const documents = await buildSeedDocuments(seedCount, 4);
    await User.users.insertMany(documents);
  }

  const uploadsDir =
    overrides.uploadsDir || fs.mkdtempSync(path.join(os.tmpdir(), 'lab24-uploads-'));
  const application = createApplication({
    db,
    client,
    logger,
    config: {
      rateLimitMax: 100000,
      wsPort: 0,
      uploadsDir,
      ...overrides,
    },
  });

  let server = null;
  let changeStream = null;

  async function listen() {
    if (!server) {
      await new Promise((resolve) => {
        server = application.app.listen(0, resolve);
      });
    }
    return server.address().port;
  }

  async function startRealtime() {
    await application.wsHub.start();
    changeStream = startUserChangeStream({
      db,
      wsHub: application.wsHub,
      logger,
    });
    await sleep(300);
    return application.wsHub.port;
  }

  async function close() {
    if (changeStream) {
      await changeStream.close().catch(() => {});
      changeStream = null;
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      server = null;
    }
    await application.wsHub.stop();
    await client.close().catch(() => {});
    await memory.stop();
    fs.rmSync(uploadsDir, { recursive: true, force: true });
  }

  return {
    application,
    app: application.app,
    db,
    client,
    logger,
    memory,
    uploadsDir,
    listen,
    startRealtime,
    close,
  };
}

function http(app) {
  return request(app.callback());
}

async function login(app, email, password) {
  const response = await http(app).post('/api/auth/login').send({ email, password });
  return { status: response.status, body: response.body };
}

async function loginTokens(app, email, password) {
  const result = await login(app, email, password);
  if (result.status !== 200) {
    throw new Error(`login failed: ${result.status} ${JSON.stringify(result.body)}`);
  }
  return result.body;
}

function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

function connectWs(url, token) {
  const target = token ? `${url}?token=${encodeURIComponent(token)}` : url;
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(target);
    socket.once('open', () => resolve(socket));
    socket.once('error', reject);
  });
}

function waitForEvent(socket, predicate, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error('WebSocket event timeout'));
    }, timeoutMs);

    function onMessage(raw) {
      const message = JSON.parse(raw.toString());
      if (predicate(message)) {
        clearTimeout(timer);
        socket.off('message', onMessage);
        resolve(message);
      }
    }

    socket.on('message', onMessage);
  });
}

module.exports = {
  auth,
  connectWs,
  createTestContext,
  http,
  login,
  loginTokens,
  sleep,
  waitForEvent,
};
