const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { HttpError } = require('../errors');

class TokenService {
  constructor({ config, logger }) {
    this.config = config;
    this.logger = logger;
    this.refreshTokens = new Map();
  }

  payloadOf(user) {
    return {
      userId: user._id.toString(),
      email: user.email,
      role: user.role || 'user',
    };
  }

  signAccess(user) {
    return jwt.sign(this.payloadOf(user), this.config.jwtSecret, {
      algorithm: 'HS256',
      expiresIn: this.config.accessTokenTtl,
      jwtid: crypto.randomUUID(),
    });
  }

  signRefresh(user, jti = crypto.randomUUID()) {
    this.purgeExpired();
    const token = jwt.sign(
      { ...this.payloadOf(user), type: 'refresh' },
      this.config.jwtRefreshSecret,
      {
        algorithm: 'HS256',
        expiresIn: this.config.refreshTokenTtl,
        jwtid: jti,
      },
    );
    this.refreshTokens.set(jti, {
      userId: user._id.toString(),
      expiresAt: Date.now() + this.config.refreshTokenTtl * 1000,
    });
    return token;
  }

  issueTokens(user) {
    return {
      accessToken: this.signAccess(user),
      refreshToken: this.signRefresh(user),
      expiresIn: this.config.accessTokenTtl,
    };
  }

  verifyAccess(token) {
    try {
      return jwt.verify(token, this.config.jwtSecret, { algorithms: ['HS256'] });
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        throw new HttpError(401, 'Token expired', [
          { field: 'authorization', message: 'обновите токен через /api/auth/refresh' },
        ]);
      }
      throw new HttpError(401, 'Unauthorized');
    }
  }

  purgeExpired(now = Date.now()) {
    for (const [jti, record] of this.refreshTokens) {
      if (record.expiresAt <= now) {
        this.refreshTokens.delete(jti);
      }
    }
  }

  verifyRefresh(token) {
    let payload;
    try {
      payload = jwt.verify(token, this.config.jwtRefreshSecret, {
        algorithms: ['HS256'],
      });
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        throw new HttpError(401, 'Refresh token expired');
      }
      throw new HttpError(401, 'Unauthorized');
    }
    this.purgeExpired();
    if (payload.type !== 'refresh' || !this.refreshTokens.has(payload.jti)) {
      throw new HttpError(401, 'Unauthorized');
    }
    return payload;
  }

  revoke(jti) {
    this.refreshTokens.delete(jti);
  }

  revokeByToken(refreshToken) {
    try {
      const payload = jwt.verify(refreshToken, this.config.jwtRefreshSecret, {
        algorithms: ['HS256'],
      });
      this.revoke(payload.jti);
      return payload;
    } catch {
      return null;
    }
  }
}

module.exports = TokenService;
