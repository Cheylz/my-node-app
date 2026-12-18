const defaultConfig = require('./config');
const User = require('./models/user');
const { TtlCache } = require('./lib/cache');
const Mailer = require('./lib/mailer');
const WsHub = require('./lib/wsHub');
const { Metrics } = require('./lib/metrics');
const TokenService = require('./services/tokenService');
const AuthService = require('./services/authService');
const UserService = require('./services/userService');
const UserController = require('./controllers/userController');
const AuthController = require('./controllers/authController');
const AdminController = require('./controllers/adminController');
const SystemController = require('./controllers/systemController');
const createRouter = require('./routes');
const createApp = require('./app');

function createApplication({ db, client, logger, config: overrides = {} }) {
  const config = { ...defaultConfig, ...overrides };
  User.useDatabase(db, logger, client);

  const cache = new TtlCache({ ttlMs: config.cacheTtlMs });
  const metrics = new Metrics();
  const mailer = new Mailer({ logger });
  const tokenService = new TokenService({ config, logger });
  const wsHub = new WsHub({
    port: config.wsPort,
    logger,
    authorize: (token) => tokenService.verifyAccess(token),
  });
  const userService = new UserService({ logger, config, cache, mailer });
  const authService = new AuthService({ logger, tokenService, config, mailer });

  const controller = new UserController(userService);
  const authController = new AuthController(authService);
  const adminController = new AdminController(userService);
  const systemController = new SystemController({
    db,
    metrics,
    cache,
    config,
    logger,
  });

  const router = createRouter({
    controller,
    authController,
    adminController,
    systemController,
    tokenService,
    config,
  });
  const app = createApp({ db, client, logger, config, router, metrics });

  return {
    app,
    config,
    cache,
    metrics,
    mailer,
    wsHub,
    tokenService,
    userService,
    authService,
  };
}

module.exports = { createApplication };
