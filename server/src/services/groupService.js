const mongoose = require('mongoose');
const Group = require('../models/Group');
const User = require('../models/User');
const Grant = require('../models/Grant');
const AppError = require('../utils/AppError');
const auditService = require('./auditService');

/**
 * Walk upward from `proposedParentId` to make sure `groupId` is not an ancestor.
 * If it is, linking `groupId -> proposedParentId` would create a cycle.
 */
async function assertNoCycle(groupId, proposedParentId) {
  if (!proposedParentId) return;

  const targetId = groupId ? groupId.toString() : null;
  let cursorId = proposedParentId.toString();

  if (targetId && cursorId === targetId) {
    throw new AppError(400, 'A group cannot be its own parent');
  }

  const visited = new Set();
  while (cursorId) {
    if (targetId && cursorId === targetId) {
      throw new AppError(400, 'Group hierarchy cannot contain a cycle');
    }
    if (visited.has(cursorId)) {
      throw new AppError(400, 'Existing group hierarchy contains a cycle');
    }
    visited.add(cursorId);

    const parent = await Group.findById(cursorId).select('parentId').lean();
    if (!parent) {
      throw new AppError(404, 'Parent group not found');
    }
    cursorId = parent.parentId ? parent.parentId.toString() : null;
  }
}

async function listGroups() {
  return Group.find({}).sort({ name: 1 }).lean();
}

async function createGroup({ name, parentId = null }, actorId = null) {
  if (parentId) {
    if (!mongoose.isValidObjectId(parentId)) {
      throw new AppError(400, 'Invalid parentId');
    }
    const parent = await Group.findById(parentId);
    if (!parent) {
      throw new AppError(404, 'Parent group not found');
    }
  }

  const existing = await Group.findOne({ name: name.trim() });
  if (existing) {
    throw new AppError(409, 'Group name already exists');
  }

  const group = await Group.create({
    name: name.trim(),
    parentId: parentId || null,
  });

  await auditService.append({
    actorId,
    action: 'group.create',
    targetType: 'group',
    targetId: group._id,
    details: { name: group.name, parentId: group.parentId ? group.parentId.toString() : null },
  });

  return group;
}

async function updateGroup(id, updates, actorId = null) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid group id');
  }

  const group = await Group.findById(id);
  if (!group) {
    throw new AppError(404, 'Group not found');
  }

  if (updates.name !== undefined) {
    const trimmed = updates.name.trim();
    const conflict = await Group.findOne({ name: trimmed, _id: { $ne: id } });
    if (conflict) {
      throw new AppError(409, 'Group name already exists');
    }
    group.name = trimmed;
  }

  if (updates.parentId !== undefined) {
    if (updates.parentId !== null && !mongoose.isValidObjectId(updates.parentId)) {
      throw new AppError(400, 'Invalid parentId');
    }
    await assertNoCycle(id, updates.parentId);
    group.parentId = updates.parentId;
  }

  await group.save();

  await auditService.append({
    actorId,
    action: 'group.update',
    targetType: 'group',
    targetId: group._id,
    details: updates,
  });

  return group;
}

async function deleteGroup(id, actorId = null) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'Invalid group id');
  }

  const group = await Group.findById(id);
  if (!group) {
    throw new AppError(404, 'Group not found');
  }

  const hasChildren = await Group.exists({ parentId: id });
  if (hasChildren) {
    throw new AppError(400, 'Cannot delete a group that still has child groups');
  }

  await User.updateMany({ groupIds: id }, { $pull: { groupIds: id } });
  await Grant.deleteMany({ subjectType: 'group', subjectId: id });
  await group.deleteOne();

  await auditService.append({
    actorId,
    action: 'group.delete',
    targetType: 'group',
    targetId: group._id,
    details: { name: group.name },
  });
}

module.exports = {
  assertNoCycle,
  listGroups,
  createGroup,
  updateGroup,
  deleteGroup,
};
