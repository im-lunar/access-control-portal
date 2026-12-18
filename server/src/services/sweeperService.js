const cron = require('node-cron');
const AccessRequest = require('../models/AccessRequest');
const requestService = require('./requestService');
const auditService = require('./auditService');

/**
 * Housekeeping job that marks approved temporary requests as `expired`
 * once `expiresAt` has passed. Access enforcement never relies on this timer
 * because entitlementService compares `expiresAt` against `now` on every check.
 */
async function sweepExpiredRequests() {
  const now = new Date();
  const expired = await AccessRequest.find({
    status: 'approved',
    expiresAt: { $lte: now },
  });

  for (const reqDoc of expired) {
    requestService.assertValidTransition(reqDoc.status, 'expired');
    reqDoc.status = 'expired';
    await reqDoc.save();

    await auditService.append({
      actorId: null,
      action: 'request.expire',
      targetType: 'access_request',
      targetId: reqDoc._id,
      details: { expiredAt: reqDoc.expiresAt.toISOString() },
    });
  }

  return expired.length;
}

function startSweeper() {
  return cron.schedule('* * * * *', () => {
    sweepExpiredRequests().catch((err) => {
      console.error('Sweeper error:', err.message);
    });
  });
}

module.exports = {
  sweepExpiredRequests,
  startSweeper,
};
