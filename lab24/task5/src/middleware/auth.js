const { HttpError } = require('../errors');

function extractToken(ctx) {
  const header = ctx.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice(7).trim();
  return token || null;
}

function authMiddleware(tokenService) {
  return async (ctx, next) => {
    const token = extractToken(ctx);
    if (!token) {
      throw new HttpError(401, 'Unauthorized');
    }
    const payload = tokenService.verifyAccess(token);
    ctx.state.user = {
      userId: payload.userId,
      email: payload.email,
      role: payload.role,
    };
    await next();
  };
}

function requireRole(...roles) {
  return async (ctx, next) => {
    const user = ctx.state.user;
    if (!user) {
      throw new HttpError(401, 'Unauthorized');
    }
    if (!roles.includes(user.role)) {
      throw new HttpError(403, `Forbidden: ${roles.join(' or ')} role required`);
    }
    await next();
  };
}

function requireSelfOrAdmin(param = 'id') {
  return async (ctx, next) => {
    const user = ctx.state.user;
    if (!user) {
      throw new HttpError(401, 'Unauthorized');
    }
    if (user.role === 'admin' || user.userId === ctx.params[param]) {
      await next();
      return;
    }
    throw new HttpError(403, 'Forbidden: admin or owner required');
  };
}

module.exports = { authMiddleware, requireRole, requireSelfOrAdmin };
