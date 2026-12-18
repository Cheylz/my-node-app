const { HttpError } = require('../errors');

function findUnsafeKey(value, path = '') {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const found = findUnsafeKey(value[index], `${path}[${index}]`);
      if (found) {
        return found;
      }
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.')) {
        return path ? `${path}.${key}` : key;
      }
      const found = findUnsafeKey(entry, path ? `${path}.${key}` : key);
      if (found) {
        return found;
      }
    }
  }
  return null;
}

function validationMiddleware(schema, source = 'body') {
  return async (ctx, next) => {
    const input =
      source === 'query'
        ? ctx.query
        : source === 'params'
          ? ctx.params
          : ctx.request.body;

    const unsafeKey = findUnsafeKey(input);
    if (unsafeKey) {
      throw new HttpError(400, 'Validation failed', [
        { field: unsafeKey, message: 'запрещённый ключ (NoSQL-инъекция)' },
      ]);
    }

    const { error, value } = schema.validate(input, {
      abortEarly: false,
      stripUnknown: true,
      convert: true,
    });
    if (error) {
      const details = error.details.map((detail) => ({
        field: detail.path.join('.'),
        message: detail.message,
      }));
      throw new HttpError(400, 'Validation failed', details);
    }
    ctx.state.validated = value;
    await next();
  };
}

module.exports = validationMiddleware;
