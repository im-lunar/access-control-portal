const mongoose = require('mongoose');
const AccessRequest = require('../models/AccessRequest');
const Resource = require('../models/Resource');
const Grant = require('../models/Grant');
const entitlementService = require('./entitlementService');
const auditService = require('./auditService');
const AppError = require('../utils/AppError');

const VALID_TRANSITIONS = {
  pending: ['approved', 'rejected'],
  approved: ['expired', 'revoked'],
  rejected: [],
  expired: [],
  revoked: [],
};

/**
 * Single source of truth for AccessRequest state transitions.
 */
function assertValidTransition(fromStatus, toStatus) {
  const allowed = VALID_TRANSITIONS[fromStatus] || [];
  if (!allowed.includes(toStatus)) {
    throw new AppError(400, `Invalid request transition: ${fromStatus} -> ${toStatus}`);
  }
}

async function createRequest({ requesterId, resourceId, level, reason, durationMinutes }) {
  if (!mongoose.isValidObjectId(resourceId)) {
    throw new AppError(400, 'Invalid resourceId');
  }

  const resource = await Resource.findById(resourceId);
  if (!resource || resource.status !== 'active') {
    throw new AppError(404, 'Active resource not found');
  }

  if (durationMinutes > resource.maxDurationMinutes) {
    throw new AppError(
      400,
      `Duration exceeds resource maximum of ${resource.maxDurationMinutes} minutes`
    );
  }

  const currentCheck = await entitlementService.check(requesterId, resourceId, level);
  if (currentCheck.allowed) {
    throw new AppError(409, 'You already have equal or higher access to this resource');
  }

  const pendingExists = await AccessRequest.exists({
    requesterId,
    resourceId,
    status: 'pending',
  });
  if (pendingExists) {
    throw new AppError(409, 'You already have a pending request for this resource');
  }

  const accessRequest = await AccessRequest.create({
    requesterId,
    resourceId,
    level,
    reason: reason.trim(),
    durationMinutes,
  });

  await auditService.append({
    actorId: requesterId,
    action: 'request.create',
    targetType: 'access_request',
    targetId: accessRequest._id,
    details: { resourceId: resourceId.toString(), level, durationMinutes },
  });

  return accessRequest;
}

async function listMyRequests(requesterId) {
  return AccessRequest.find({ requesterId })
    .populate('resourceId', 'name environment address')
    .sort({ _id: -1 })
    .lean();
}

async function listRequests({ status } = {}) {
  const filter = {};
  if (status) {
    filter.status = status;
  }

  return AccessRequest.find(filter)
    .populate('requesterId', 'email name role')
    .populate('resourceId', 'name environment address')
    .populate('reviewedBy', 'email name')
    .sort({ _id: -1 })
    .lean();
}

async function approveRequest(id, reviewerId) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid request id');
  }

  const accessRequest = await AccessRequest.findById(id);
  if (!accessRequest) {
    throw new AppError(404, 'Access request not found');
  }

  if (accessRequest.requesterId.toString() === reviewerId.toString()) {
    throw new AppError(403, 'You cannot approve your own request');
  }

  assertValidTransition(accessRequest.status, 'approved');

  const now = new Date();
  const expiresAt = new Date(now.getTime() + accessRequest.durationMinutes * 60 * 1000);

  const grant = await Grant.create({
    subjectType: 'user',
    subjectId: accessRequest.requesterId,
    resourceId: accessRequest.resourceId,
    level: accessRequest.level,
    expiresAt,
    createdBy: reviewerId,
  });

  accessRequest.status = 'approved';
  accessRequest.reviewedBy = reviewerId;
  accessRequest.reviewedAt = now;
  accessRequest.grantId = grant._id;
  accessRequest.expiresAt = expiresAt;
  await accessRequest.save();

  await auditService.append({
    actorId: reviewerId,
    action: 'request.approve',
    targetType: 'access_request',
    targetId: accessRequest._id,
    details: { grantId: grant._id.toString(), expiresAt: expiresAt.toISOString() },
  });

  return accessRequest;
}

async function rejectRequest(id, reviewerId) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid request id');
  }

  const accessRequest = await AccessRequest.findById(id);
  if (!accessRequest) {
    throw new AppError(404, 'Access request not found');
  }

  if (accessRequest.requesterId.toString() === reviewerId.toString()) {
    throw new AppError(403, 'You cannot reject your own request');
  }

  assertValidTransition(accessRequest.status, 'rejected');

  accessRequest.status = 'rejected';
  accessRequest.reviewedBy = reviewerId;
  accessRequest.reviewedAt = new Date();
  await accessRequest.save();

  await auditService.append({
    actorId: reviewerId,
    action: 'request.reject',
    targetType: 'access_request',
    targetId: accessRequest._id,
  });

  return accessRequest;
}

async function revokeRequest(id, reviewerId) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid request id');
  }

  const accessRequest = await AccessRequest.findById(id);
  if (!accessRequest) {
    throw new AppError(404, 'Access request not found');
  }

  assertValidTransition(accessRequest.status, 'revoked');

  if (accessRequest.grantId) {
    await Grant.findByIdAndUpdate(accessRequest.grantId, {
      revokedAt: new Date(),
    });
  }

  accessRequest.status = 'revoked';
  await accessRequest.save();

  await auditService.append({
    actorId: reviewerId,
    action: 'request.revoke',
    targetType: 'access_request',
    targetId: accessRequest._id,
    details: { grantId: accessRequest.grantId ? accessRequest.grantId.toString() : null },
  });

  return accessRequest;
}

module.exports = {
  assertValidTransition,
  createRequest,
  listMyRequests,
  listRequests,
  approveRequest,
  rejectRequest,
  revokeRequest,
};
