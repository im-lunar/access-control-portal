const mongoose = require('mongoose');
const User = require('../models/User');
const Group = require('../models/Group');
const Session = require('../models/Session');
const Grant = require('../models/Grant');
const AppError = require('../utils/AppError');
const auditService = require('./auditService');

async function validateGroupIds(groupIds) {
  const uniqueIds = [...new Set(groupIds)];
  for (const gid of uniqueIds) {
    if (!mongoose.isValidObjectId(gid)) {
      throw new AppError(400, `Invalid group id: ${gid}`);
    }
  }

  if (uniqueIds.length > 0) {
    const count = await Group.countDocuments({ _id: { $in: uniqueIds } });
    if (count !== uniqueIds.length) {
      throw new AppError(404, 'One or more groups not found');
    }
  }

  return uniqueIds;
}

async function listUsers() {
  return User.find({}).sort({ createdAt: -1 }).lean();
}

async function createUser({ email, name, role = 'user', status = 'active', groupIds = [] }, actorId = null) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new AppError(409, 'Email already exists');
  }

  const validGroupIds = await validateGroupIds(groupIds);

  const user = await User.create({
    email: normalizedEmail,
    name: name.trim(),
    role,
    status,
    groupIds: validGroupIds,
  });

  await auditService.append({
    actorId,
    action: 'user.create',
    targetType: 'user',
    targetId: user._id,
    details: { email: user.email, role: user.role },
  });

  return user;
}

async function updateUser(id, updates, actorId = null) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid user id');
  }

  const user = await User.findById(id);
  if (!user) {
    throw new AppError(404, 'User not found');
  }

  if (updates.name !== undefined) user.name = updates.name.trim();
  if (updates.role !== undefined) user.role = updates.role;
  if (updates.status !== undefined) user.status = updates.status;

  await user.save();

  await auditService.append({
    actorId,
    action: 'user.update',
    targetType: 'user',
    targetId: user._id,
    details: updates,
  });

  return user;
}

async function updateUserGroups(id, groupIds, actorId = null) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid user id');
  }

  const user = await User.findById(id);
  if (!user) {
    throw new AppError(404, 'User not found');
  }

  user.groupIds = await validateGroupIds(groupIds);
  await user.save();

  await auditService.append({
    actorId,
    action: 'user.groups_update',
    targetType: 'user',
    targetId: user._id,
    details: { groupIds: user.groupIds.map((g) => g.toString()) },
  });

  return user;
}

async function deleteUser(id, actorId) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid user id');
  }

  if (actorId && id === actorId.toString()) {
    throw new AppError(400, 'You cannot delete your own account');
  }

  const user = await User.findById(id);
  if (!user) {
    throw new AppError(404, 'User not found');
  }

  await Session.deleteMany({ userId: id });
  await Grant.deleteMany({ subjectType: 'user', subjectId: id });
  await user.deleteOne();

  await auditService.append({
    actorId,
    action: 'user.delete',
    targetType: 'user',
    targetId: user._id,
    details: { email: user.email },
  });
}

module.exports = {
  listUsers,
  createUser,
  updateUser,
  updateUserGroups,
  deleteUser,
};
