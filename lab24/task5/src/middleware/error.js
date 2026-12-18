const { HttpError } = require('../errors');

function errorMiddleware(logger) {
  return async (ctx, next) => {
    try {
      await next();
      if (ctx.status === 404 && ctx.body === undefined) {
        ctx.status = 404;
        ctx.body = { error: 'Not found', status: 404 };
      }
    } catch (error) {
      let status = error.status || 500;
      let body;

      if (error instanceof HttpError) {
        body = { error: error.message, status };
        if (error.details) {
          body.details = error.details;
        }
      } else if (error.code === 11000) {
        status = 409;
        body = { error: 'Email already exists', status };
      } else if (error.code === 121) {
        status = 400;
        body = {
          error: 'Validation failed',
          status,
          details: [{ field: 'document', message: 'нарушена схема коллекции MongoDB' }],
        };
      } else if (error.name === 'MulterError') {
        status = 400;
        body = {
          error: 'Validation failed',
          status,
          details: [
            {
              field: 'avatar',
              message:
                error.code === 'LIMIT_FILE_SIZE'
                  ? 'файл слишком большой (максимум 2 МБ)'
                  : 'ошибка загрузки файла',
            },
          ],
        };
      } else {
        status = 500;
        body = { error: 'Internal server error', status };
        logger.error(`${ctx.method} ${ctx.path}: ${error.stack || error.message}`);
      }

      ctx.status = status;
      ctx.body = body;
    }
  };
}

module.exports = errorMiddleware;
