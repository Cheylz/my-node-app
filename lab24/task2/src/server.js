const config = require('./config');
const { printAuthor } = require('../../lib/author');
const { connectDatabase } = require('./db');
const { createLogger } = require('./logger');
const User = require('./models/user');
const UserService = require('./services/userService');
const UserController = require('./controllers/userController');
const createApp = require('./app');
const { generateUsers } = require('./seed');

async function main() {
  printAuthor();
  const logger = createLogger('INFO');
  const database = await connectDatabase({ dbName: config.dbName });
  User.useDatabase(database.db, logger);
  await User.ensureIndexes(database.db);
  logger.info('MongoDB подключена');

  if (config.autoSeed > 0 && (await User.count()) === 0) {
    const result = await User.users.insertMany(generateUsers(config.autoSeed));
    logger.info(`Демо-данные: ${result.insertedCount} пользователей`);
  }

  const service = new UserService({ logger });
  const controller = new UserController(service);
  const app = createApp({
    db: database.db,
    client: database.client,
    logger,
    controller,
  });

  const server = app.listen(config.port, () => {
    logger.info(`Koa-сервер на порту ${config.port}`);
  });

  const shutdown = async () => {
    server.close();
    await database.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
