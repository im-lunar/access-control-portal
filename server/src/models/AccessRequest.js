
const mongoose = require('mongoose');

const accessRequestSchema = new mongoose.Schema({
  requesterId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },

  resourceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Resource',
    required: true,
  },

  level: {
    type: String,
    enum: ['read', 'write', 'admin'],
    required: true,
  },

  reason: {
    type: String,
    required: true,
    minlength: 10,
    trim: true,
  },

  durationMinutes: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isInteger,
  },

  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'expired', 'revoked'],
    default: 'pending',
  },

  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },

  reviewedAt: {
    type: Date,
    default: null,
  },

  grantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Grant',
    default: null,
  },

  expiresAt: {
    type: Date,
    default: null,
  },
});

module.exports = mongoose.models.AccessRequest || mongoose.model('AccessRequest', accessRequestSchema);
