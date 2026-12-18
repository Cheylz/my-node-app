function dbMiddleware(db, client) {
  return async (ctx, next) => {
    ctx.db = db;
    ctx.mongoClient = client;
    await next();
  };
}

module.exports = dbMiddleware;
