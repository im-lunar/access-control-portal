const mongoose = require('mongoose');

const User = require('../models/User');
const Group = require('../models/Group');
const Resource = require('../models/Resource');
const Grant = require('../models/Grant');
const AppError = require('../utils/AppError');

const LEVEL_RANK = {
  read: 1,
  write: 2,
  admin: 3,
};

/**
 * Collect all group IDs the user belongs to, plus every ancestor group
 * by walking `parentId` upward. Guards against cycles with a visited set.
 * Returns a Map<groupIdString, viaDescription>.
 */
async function collectUserGroupsWithAncestors(directGroupIds) {
  const groupViaMap = new Map();
  if (!directGroupIds || directGroupIds.length === 0) {
    return groupViaMap;
  }

  // Load all groups once so ancestor traversal is fast and avoids N+1 queries.
  const allGroups = await Group.find({}).lean();
  const groupById = new Map(allGroups.map((g) => [g._id.toString(), g]));

  for (const rawId of directGroupIds) {
    const startId = rawId.toString();
    const startGroup = groupById.get(startId);
    if (!startGroup) continue;

    const visited = new Set();
    let current = startGroup;
    let depth = 0;

    while (current && !visited.has(current._id.toString())) {
      const currentId = current._id.toString();
      visited.add(currentId);

      const via =
        depth === 0
          ? `group ${current.name}`
          : `group ${startGroup.name} (inherited from ${current.name})`;

      // Prefer a direct membership explanation over an inherited one if both exist.
      if (!groupViaMap.has(currentId) || depth === 0) {
        groupViaMap.set(currentId, via);
      }

      current = current.parentId ? groupById.get(current.parentId.toString()) : null;
      depth += 1;
    }
  }

  return groupViaMap;
}

/**
 * Resolve all effective entitlements for a user across direct and inherited group grants
 * as well as direct user grants. Highest level wins per resource.
 */
async function resolveUserAccess(userId) {
  const user = await User.findById(userId).lean();
  if (!user || user.status !== 'active') {
    return [];
  }

  const groupViaMap = await collectUserGroupsWithAncestors(user.groupIds);
  const groupObjectIds = Array.from(groupViaMap.keys()).map(
    (id) => new mongoose.Types.ObjectId(id)
  );

  const now = new Date();
  const subjectFilters = [{ subjectType: 'user', subjectId: user._id }];
  if (groupObjectIds.length > 0) {
    subjectFilters.push({ subjectType: 'group', subjectId: { $in: groupObjectIds } });
  }

  const grants = await Grant.find({
    revokedAt: null,
    $and: [
      { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
      { $or: subjectFilters },
    ],
  }).lean();

  if (grants.length === 0) {
    return [];
  }

  const resourceIds = [...new Set(grants.map((g) => g.resourceId.toString()))];
  const resources = await Resource.find({
    _id: { $in: resourceIds },
    status: 'active',
  }).lean();
  const resourceById = new Map(resources.map((r) => [r._id.toString(), r]));

  const bestByResource = new Map();

  for (const grant of grants) {
    const resId = grant.resourceId.toString();
    const resource = resourceById.get(resId);
    if (!resource) continue; // Ignore disabled or missing resources.

    const via =
      grant.subjectType === 'user'
        ? grant.expiresAt
          ? 'direct temporary grant'
          : 'direct user grant'
        : groupViaMap.get(grant.subjectId.toString()) || 'group grant';

    const existing = bestByResource.get(resId);
    if (!existing || LEVEL_RANK[grant.level] > LEVEL_RANK[existing.level]) {
      bestByResource.set(resId, {
        resourceId: resId,
        resourceName: resource.name,
        environment: resource.environment,
        level: grant.level,
        via,
      });
    }
  }

  return Array.from(bestByResource.values());
}

/**
 * Decide whether a user has at least `requiredLevel` access to `resourceId`,
 * returning a human-readable reason.
 */
async function check(userId, resourceId, requiredLevel = 'read') {
  if (!LEVEL_RANK[requiredLevel]) {
    throw new AppError(400, 'Invalid access level');
  }

  if (!mongoose.isValidObjectId(resourceId)) {
    return { allowed: false, level: null, reason: 'resource not found' };
  }

  const resource = await Resource.findById(resourceId).lean();
  if (!resource) {
    return { allowed: false, level: null, reason: 'resource not found' };
  }

  if (resource.status !== 'active') {
    return { allowed: false, level: null, reason: 'resource is disabled' };
  }

  const entitlements = await resolveUserAccess(userId);
  const match = entitlements.find((e) => e.resourceId === resourceId.toString());

  if (!match) {
    return { allowed: false, level: null, reason: 'no grant' };
  }

  if (LEVEL_RANK[match.level] >= LEVEL_RANK[requiredLevel]) {
    return {
      allowed: true,
      level: match.level,
      reason: `${match.level} via ${match.via}`,
    };
  }

  return {
    allowed: false,
    level: match.level,
    reason: `insufficient level: has ${match.level} via ${match.via}, requires ${requiredLevel}`,
  };
}

module.exports = {
  LEVEL_RANK,
  resolveUserAccess,
  check,
};
