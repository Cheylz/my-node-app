function createSystemController({ metrics, cache, database, service }) {
  const startedAt = Date.now();

  return {
    async metrics(ctx) {
      ctx.body = {
        ...metrics.snapshot(),
        cache: cache.stats(),
      };
    },

    async health(ctx) {
      let dbStatus = 'connected';
      try {
        await database.db.command({ ping: 1 });
      } catch (error) {
        dbStatus = 'disconnected';
      }
      ctx.body = {
        status: dbStatus === 'connected' ? 'ok' : 'degraded',
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        db: dbStatus,
        mode: database.mode,
        students: await service.dao.count(),
      };
    },
  };
}

module.exports = { createSystemController };
