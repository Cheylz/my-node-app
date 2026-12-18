const config = require('./config');
const { printAuthor } = require('../../lib/author');
const { GROUP_NAME } = require('../../lib/mongo');
const { connectDatabase } = require('./db');
const { createLogger } = require('./logger');
const User = require('./models/user');
const { buildSeedDocuments } = require('./seed');
const { createApplication } = require('./application');
const { startUserChangeStream } = require('./lib/changeStream');

async function main() {
  printAuthor();
  const logger = createLogger({
    format: config.logFormat,
    serviceName: config.serviceName,
  });
  const database = await connectDatabase({ dbName: config.dbName });
  User.useDatabase(database.db, logger, database.client);
  await User.ensureIndexes(database.db);
  logger.info('MongoDB подключена');
  logger.info(`Группа: ${GROUP_NAME}`);

  if (config.autoSeed > 0 && (await User.users.countDocuments({})) === 0) {
    const documents = await buildSeedDocuments(config.autoSeed, config.bcryptRounds);
    await User.users.insertMany(documents);
    logger.info(`Демо-данные: ${documents.length} пользователей`);
    logger.info(
      'Демо-аккаунты: admin@example.com / admin123 (admin), user1@example.com / user123 (user)',
    );
  }

  const application = createApplication({
    db: database.db,
    client: database.client,
    logger,
  });
  await application.wsHub.start();

  let changeStream = null;
  try {
    changeStream = startUserChangeStream({
      db: database.db,
      wsHub: application.wsHub,
      logger,
    });
  } catch (error) {
    logger.error(`Change Stream недоступен: ${error.message}`);
  }

  const server = application.app.listen(config.port, () => {
    logger.info(`Приложение запущено на порту ${config.port}`);
    logger.info(`Swagger: http://localhost:${config.port}/api-docs`);
    logger.info(`Metrics: http://localhost:${config.port}/metrics`);
    logger.info(`Health: http://localhost:${config.port}/health`);
    logger.info(`WebSocket: ws://localhost:${application.wsHub.port}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info(`Остановка сервера (${signal})`);
    if (changeStream) {
      await changeStream.close().catch(() => {});
    }
    await application.wsHub.stop();
    await new Promise((resolve) => server.close(() => resolve()));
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
