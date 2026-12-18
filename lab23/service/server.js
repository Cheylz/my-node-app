const config = require('./config');
const { printAuthor } = require('../lib/author');
const { openDatabase } = require('../lib/mongo');
const { createLogger } = require('./lib/logger');
const { Metrics } = require('./lib/metrics');
const { MemoryCache } = require('./lib/cache');
const StudentDAO = require('./dao/StudentDAO');
const StudentService = require('./services/studentService');
const StudentController = require('./controllers/studentController');
const { createSystemController } = require('./controllers/systemController');
const createRouter = require('./routes');
const createApp = require('./app');
const { createHub } = require('./realtime/wsHub');
const { startChangeStream } = require('./streams/changeStream');
const { seedStudents } = require('./scripts/seed');

async function main() {
  printAuthor();
  const logger = createLogger(config.groupName);
  const database = await openDatabase({ dbName: config.dbName, verbose: false });
  logger.info(`MongoDB подключена: ${config.dbName} (${database.mode})`);

  const dao = new StudentDAO({
    db: database.db,
    client: database.client,
    logger,
  });
  await dao.applySchema();
  await dao.ensureIndexes();
  logger.info('Валидатор коллекции и индексы созданы: group_name_1, name_text, email_1');

  const service = new StudentService(dao);

  if (config.autoSeed > 0 && (await dao.count()) === 0) {
    const inserted = await seedStudents(service, config.autoSeed);
    logger.info(`База заполнена демо-данными: ${inserted} студентов`);
  }

  const metrics = new Metrics();
  const cache = new MemoryCache(config.cacheTtlMs);
  const controller = new StudentController(service);
  const system = createSystemController({ metrics, cache, database, service });
  const router = createRouter({ controller, system });
  const app = createApp({ db: database.db, metrics, cache, logger, router });

  const hub = createHub(config.wsPort, logger);
  logger.info(`WebSocket на порту ${config.wsPort}`);

  const changeStream = startChangeStream({ db: database.db, hub, logger });
  logger.info('Change Stream запущен');

  const server = app.listen(config.port, () => {
    logger.info(`Koa-сервер на порту ${config.port}`);
    logger.info(`Сервер: http://localhost:${config.port}/api/students`);
    logger.info(`Метрики: http://localhost:${config.port}/api/metrics`);
  });

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) {
      return;
    }
    stopping = true;
    logger.info(`Получен ${signal}, остановка сервера`);
    server.close();
    await changeStream.close();
    await hub.close();
    await database.close();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
