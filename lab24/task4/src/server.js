const config = require('./config');
const { printAuthor } = require('../../lib/author');
const { connectDatabase } = require('./db');
const { createLogger } = require('./logger');
const User = require('./models/user');
const UserService = require('./services/userService');
const TokenService = require('./services/tokenService');
const AuthService = require('./services/authService');
const UserController = require('./controllers/userController');
const AuthController = require('./controllers/authController');
const AdminController = require('./controllers/adminController');
const createRouter = require('./routes');
const createApp = require('./app');
const { buildSeedDocuments } = require('./seed');

async function main() {
  printAuthor();
  const logger = createLogger('INFO');
  const database = await connectDatabase({ dbName: config.dbName });
  User.useDatabase(database.db, logger);
  await User.ensureIndexes(database.db);
  logger.info('MongoDB подключена');

  if (config.autoSeed > 0 && (await User.count()) === 0) {
    const documents = await buildSeedDocuments(config.autoSeed, config.bcryptRounds);
    await User.users.insertMany(documents);
    logger.info(`Демо-данные: ${documents.length} пользователей`);
    logger.info(
      'Демо-аккаунты: admin@example.com / admin123 (admin), user1@example.com / user123 (user)',
    );
  }

  const tokenService = new TokenService({ config, logger });
  const userService = new UserService({ logger });
  const authService = new AuthService({ logger, tokenService, config });
  const controller = new UserController(userService);
  const authController = new AuthController(authService);
  const adminController = new AdminController(userService);
  const router = createRouter({
    controller,
    authController,
    adminController,
    tokenService,
  });
  const app = createApp({
    db: database.db,
    client: database.client,
    logger,
    config,
    router,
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
