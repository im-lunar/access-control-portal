const mongoose = require('mongoose');
const Session = require('../models/Session');
const AppError = require('../utils/AppError');
const auditService = require('./auditService');

async function listSessions() {
  return Session.find({})
    .populate('userId', 'email name role status')
    .sort({ createdAt: -1 })
    .lean();
}

async function revokeSession(id, actorId = null) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid session id');
  }

  const session = await Session.findById(id);
  if (!session) {
    throw new AppError(404, 'Session not found');
  }

  if (!session.revokedAt) {
    session.revokedAt = new Date();
    await session.save();
  }

  await auditService.append({
    actorId,
    action: 'session.revoke',
    targetType: 'session',
    targetId: session._id,
    details: { userId: session.userId.toString() },
  });

  return session;
}

module.exports = {
  listSessions,
  revokeSession,
};
