const jwt = require('jsonwebtoken');

const Session = require('../models/Session');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const env = require('../config/env');

/**
 * Authenticate the request via Bearer JWT and verify that both the DB session
 * and user are still active, so revoking a session or disabling a user takes effect immediately.
 */
async function auth(req, res, next) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return next(new AppError(401, 'Authentication required'));
    }

    const token = header.slice(7).trim();
    let payload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET);
    } catch {
      return next(new AppError(401, 'Invalid or expired token'));
    }

    const session = await Session.findById(payload.sessionId);
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      return next(new AppError(401, 'Session is invalid or revoked'));
    }

    const user = await User.findById(payload.userId);
    if (!user || user.status !== 'active') {
      return next(new AppError(401, 'User account is disabled or missing'));
    }

    req.user = user;
    req.session = session;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = auth;
