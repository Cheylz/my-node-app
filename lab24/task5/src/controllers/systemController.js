const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const swaggerUiDist = require('swagger-ui-dist');
const { HttpError } = require('../errors');
const { buildOpenApiSpec, swaggerHtml } = require('../lib/openapi');

const AVATAR_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

let swaggerAssets = null;

function loadSwaggerAssets() {
  if (!swaggerAssets) {
    const directory = swaggerUiDist.absolutePath();
    swaggerAssets = new Map([
      [
        'swagger-ui.css',
        { type: 'text/css; charset=utf-8', content: fs.readFileSync(path.join(directory, 'swagger-ui.css')) },
      ],
      [
        'swagger-ui-bundle.js',
        {
          type: 'application/javascript; charset=utf-8',
          content: fs.readFileSync(path.join(directory, 'swagger-ui-bundle.js')),
        },
      ],
      [
        'swagger-ui-standalone-preset.js',
        {
          type: 'application/javascript; charset=utf-8',
          content: fs.readFileSync(
            path.join(directory, 'swagger-ui-standalone-preset.js'),
          ),
        },
      ],
    ]);
  }
  return swaggerAssets;
}

class SystemController {
  constructor({ db, metrics, cache, config, logger }) {
    this.db = db;
    this.metrics = metrics;
    this.cache = cache;
    this.config = config;
    this.logger = logger;
    this.health = this.health.bind(this);
    this.ready = this.ready.bind(this);
    this.metricsEndpoint = this.metricsEndpoint.bind(this);
    this.apiDocs = this.apiDocs.bind(this);
    this.openapi = this.openapi.bind(this);
    this.swaggerAsset = this.swaggerAsset.bind(this);
    this.avatarFile = this.avatarFile.bind(this);
  }

  async health(ctx) {
    let dbState = 'connected';
    try {
      await this.db.command({ ping: 1 });
    } catch (error) {
      dbState = 'disconnected';
      this.logger.error(`Healthcheck: MongoDB недоступна (${error.message})`);
    }
    const ok = dbState === 'connected';
    ctx.status = ok ? 200 : 503;
    ctx.body = {
      status: ok ? 'ok' : 'error',
      uptime: Math.round(process.uptime()),
      db: dbState,
    };
  }

  async ready(ctx) {
    try {
      await this.db.command({ ping: 1 });
      const collections = await this.db
        .listCollections({}, { nameOnly: true })
        .toArray();
      ctx.body = {
        status: 'ready',
        db: 'connected',
        version: this.config.version,
        service: this.config.serviceName,
        collections: collections.map((collection) => collection.name),
        cache: this.cache.stats,
      };
    } catch (error) {
      this.logger.error(`Readinesscheck: ${error.message}`);
      ctx.status = 503;
      ctx.body = {
        status: 'not ready',
        db: 'disconnected',
        error: error.message,
      };
    }
  }

  async metricsEndpoint(ctx) {
    ctx.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    ctx.body = this.metrics.prometheus();
  }

  async apiDocs(ctx) {
    ctx.set('Content-Type', 'text/html; charset=utf-8');
    ctx.body = swaggerHtml({ title: 'Users REST API' });
  }

  async openapi(ctx) {
    ctx.body = buildOpenApiSpec({
      port: this.config.port,
      version: this.config.version,
    });
  }

  async swaggerAsset(ctx) {
    const asset = loadSwaggerAssets().get(ctx.params.file);
    if (!asset) {
      throw new HttpError(404, 'Not found');
    }
    ctx.set('Content-Type', asset.type);
    ctx.body = asset.content;
  }

  async avatarFile(ctx) {
    const file = ctx.params.file;
    if (!/^[a-f0-9]{24}\.(png|jpg|webp)$/.test(file)) {
      throw new HttpError(404, 'File not found');
    }
    const extension = file.split('.').pop();
    try {
      const content = await fsp.readFile(
        path.join(this.config.uploadsDir, 'avatars', file),
      );
      ctx.set('Content-Type', AVATAR_TYPES[extension]);
      ctx.set('Cache-Control', 'public, max-age=3600');
      ctx.body = content;
    } catch {
      throw new HttpError(404, 'File not found');
    }
  }
}

module.exports = SystemController;
