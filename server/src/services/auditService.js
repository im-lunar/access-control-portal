const crypto = require('crypto');
const mongoose = require('mongoose');
const AuditLog = require('../models/AuditLog');

const GENESIS_HASH = '0'.repeat(64);
const MAX_APPEND_RETRIES = 5;

/**
 * Deterministically serialize any JSON value with sorted object keys
 * so BSON/JS key ordering differences never alter the audit hash.
 */
function canonicalJSON(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJSON(item)).join(',')}]`;
  }

  const keys = Object.keys(value).sort();
  const entries = keys.map((key) => `${JSON.stringify(key)}:${canonicalJSON(value[key])}`);
  return `{${entries.join(',')}}`;
}

function buildCanonicalPayload({ seq, actorId, action, targetType, targetId, details, at }) {
  return canonicalJSON({
    seq,
    actorId: actorId ? actorId.toString() : null,
    action,
    targetType,
    targetId: targetId ? targetId.toString() : null,
    details: details || {},
    at: new Date(at).toISOString(),
  });
}

function computeEntryHash(prevHash, entry) {
  return crypto
    .createHash('sha256')
    .update(prevHash + buildCanonicalPayload(entry))
    .digest('hex');
}

/**
 * Append one hash-chained audit entry. Retries on duplicate `seq` (code 11000)
 * so concurrent requests still form a valid chain.
 */
async function append({ actorId = null, action, targetType, targetId = null, details = {} }) {
  for (let attempt = 0; attempt < MAX_APPEND_RETRIES; attempt += 1) {
    const last = await AuditLog.findOne({}).sort({ seq: -1 }).lean();
    const seq = last ? last.seq + 1 : 1;
    const prevHash = last ? last.hash : GENESIS_HASH;
    const at = new Date();

    const hash = computeEntryHash(prevHash, {
      seq,
      actorId,
      action,
      targetType,
      targetId,
      details,
      at,
    });

    try {
      return await AuditLog.create({
        seq,
        actorId,
        action,
        targetType,
        targetId,
        details,
        at,
        prevHash,
        hash,
      });
    } catch (err) {
      if (err && err.code === 11000 && attempt < MAX_APPEND_RETRIES - 1) {
        continue;
      }
      throw err;
    }
  }
}

/**
 * Walk the entire audit chain in `seq` order and recompute every hash.
 * Reports the first broken `seq` if any entry was modified or deleted.
 */
async function verify() {
  const entries = await AuditLog.find({}).sort({ seq: 1 }).lean();
  let expectedPrevHash = GENESIS_HASH;
  let expectedSeq = 1;
  let checked = 0;

  for (const entry of entries) {
    if (entry.seq !== expectedSeq || entry.prevHash !== expectedPrevHash) {
      return { valid: false, checked, brokenAtSeq: entry.seq };
    }

    const expectedHash = computeEntryHash(expectedPrevHash, entry);
    if (entry.hash !== expectedHash) {
      return { valid: false, checked, brokenAtSeq: entry.seq };
    }

    checked += 1;
    expectedPrevHash = entry.hash;
    expectedSeq += 1;
  }

  return { valid: true, checked, brokenAtSeq: null };
}

/**
 * Query audit logs with optional filters (`actor`, `action`, `from`, `to`) and pagination.
 */
async function listAuditLogs({ actor, action, from, to, page = 1, limit = 50 } = {}) {
  const filter = {};

  if (actor && mongoose.isValidObjectId(actor)) {
    filter.actorId = actor;
  }
  if (action) {
    filter.action = action;
  }
  if (from || to) {
    filter.at = {};
    if (from) filter.at.$gte = new Date(from);
    if (to) filter.at.$lte = new Date(to);
  }

  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const skip = (safePage - 1) * safeLimit;

  const [entries, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('actorId', 'email name role')
      .sort({ seq: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return {
    entries,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      pages: Math.ceil(total / safeLimit) || 1,
    },
  };
}

module.exports = {
  GENESIS_HASH,
  canonicalJSON,
  computeEntryHash,
  append,
  verify,
  listAuditLogs,
};
