const jwt = require('jsonwebtoken');
const { AppError } = require('../errors');

function createAuthMiddleware(jwtSecret) {
  function authenticate(req, res, next) {
    const header = req.get('authorization');
    const match = typeof header === 'string' && header.match(/^Bearer\s+(.+)$/i);
    if (!match) return next(new AppError(401, 'Authentication required'));

    try {
      const payload = jwt.verify(match[1], jwtSecret);
      if (
        typeof payload === 'string' ||
        typeof payload.sub !== 'string' ||
        !['admin', 'customer'].includes(payload.role)
      ) {
        return next(new AppError(401, 'Invalid or expired token'));
      }
      req.auth = { userId: payload.sub, role: payload.role };
      return next();
    } catch (error) {
      return next(new AppError(401, 'Invalid or expired token'));
    }
  }

  function requireRole(role) {
    return (req, res, next) => {
      if (!req.auth || req.auth.role !== role) {
        return next(new AppError(403, 'You are not allowed to perform this action'));
      }
      return next();
    };
  }

  return { authenticate, requireRole };
}

module.exports = { createAuthMiddleware };
