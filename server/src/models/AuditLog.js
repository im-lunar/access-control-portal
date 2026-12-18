
const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  seq: {
    type: Number,
    required: true,
    unique: true,
  },

  actorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },

  action: {
    type: String,
    required: true,
  },

  targetType: {
    type: String,
    required: true,
  },

  targetId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
  },

  details: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },

  at: {
    type: Date,
    required: true,
    default: Date.now,
  },

  prevHash: {
    type: String,
    required: true,
  },

  hash: {
    type: String,
    required: true,
  },
});

module.exports = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
