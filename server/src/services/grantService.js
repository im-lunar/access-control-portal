const mongoose = require('mongoose');
const Grant = require('../models/Grant');
const Group = require('../models/Group');
const User = require('../models/User');
const Resource = require('../models/Resource');
const AppError = require('../utils/AppError');
const auditService = require('./auditService');

async function listGrants() {
  return Grant.find({}).sort({ _id: -1 }).lean();
}

async function createGrant({ subjectType, subjectId, resourceId, level, expiresAt = null, createdBy }) {
  if (!mongoose.isValidObjectId(subjectId)) {
    throw new AppError(400, 'Invalid subjectId');
  }
  if (!mongoose.isValidObjectId(resourceId)) {
    throw new AppError(400, 'Invalid resourceId');
  }

  const resource = await Resource.findById(resourceId);
  if (!resource) {
    throw new AppError(404, 'Resource not found');
  }

  if (subjectType === 'group') {
    const group = await Group.findById(subjectId);
    if (!group) throw new AppError(404, 'Target group not found');
  } else {
    const user = await User.findById(subjectId);
    if (!user) throw new AppError(404, 'Target user not found');
  }

  const grant = await Grant.create({
    subjectType,
    subjectId,
    resourceId,
    level,
    expiresAt: expiresAt ? new Date(expiresAt) : null,
    createdBy,
  });

  await auditService.append({
    actorId: createdBy,
    action: 'grant.create',
    targetType: 'grant',
    targetId: grant._id,
    details: { subjectType, subjectId: subjectId.toString(), resourceId: resourceId.toString(), level },
  });

  return grant;
}

async function revokeGrant(id, actorId = null) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid grant id');
  }

  const grant = await Grant.findById(id);
  if (!grant) {
    throw new AppError(404, 'Grant not found');
  }

  if (!grant.revokedAt) {
    grant.revokedAt = new Date();
    await grant.save();
  }

  await auditService.append({
    actorId,
    action: 'grant.revoke',
    targetType: 'grant',
    targetId: grant._id,
    details: { subjectType: grant.subjectType, resourceId: grant.resourceId.toString(), level: grant.level },
  });

  return grant;
}

module.exports = {
  listGrants,
  createGrant,
  revokeGrant,
};
