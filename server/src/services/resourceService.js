const mongoose = require('mongoose');
const Resource = require('../models/Resource');
const Grant = require('../models/Grant');
const AppError = require('../utils/AppError');
const auditService = require('./auditService');

async function listResources() {
  return Resource.find({}).sort({ name: 1 }).lean();
}

async function createResource({ name, address, environment, maxDurationMinutes, status = 'active' }, actorId = null) {
  const trimmedName = name.trim();
  const existing = await Resource.findOne({ name: trimmedName });
  if (existing) {
    throw new AppError(409, 'Resource name already exists');
  }

  const resource = await Resource.create({
    name: trimmedName,
    address: address.trim(),
    environment,
    maxDurationMinutes,
    status,
  });

  await auditService.append({
    actorId,
    action: 'resource.create',
    targetType: 'resource',
    targetId: resource._id,
    details: { name: resource.name, environment: resource.environment },
  });

  return resource;
}

async function updateResource(id, updates, actorId = null) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid resource id');
  }

  const resource = await Resource.findById(id);
  if (!resource) {
    throw new AppError(404, 'Resource not found');
  }

  if (updates.name !== undefined) {
    const trimmed = updates.name.trim();
    const conflict = await Resource.findOne({ name: trimmed, _id: { $ne: id } });
    if (conflict) {
      throw new AppError(409, 'Resource name already exists');
    }
    resource.name = trimmed;
  }

  if (updates.address !== undefined) resource.address = updates.address.trim();
  if (updates.environment !== undefined) resource.environment = updates.environment;
  if (updates.maxDurationMinutes !== undefined) {
    resource.maxDurationMinutes = updates.maxDurationMinutes;
  }
  if (updates.status !== undefined) resource.status = updates.status;

  await resource.save();

  await auditService.append({
    actorId,
    action: 'resource.update',
    targetType: 'resource',
    targetId: resource._id,
    details: updates,
  });

  return resource;
}

async function deleteResource(id, actorId = null) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid resource id');
  }

  const resource = await Resource.findById(id);
  if (!resource) {
    throw new AppError(404, 'Resource not found');
  }

  await Grant.deleteMany({ resourceId: id });
  await resource.deleteOne();

  await auditService.append({
    actorId,
    action: 'resource.delete',
    targetType: 'resource',
    targetId: resource._id,
    details: { name: resource.name },
  });
}

module.exports = {
  listResources,
  createResource,
  updateResource,
  deleteResource,
};
