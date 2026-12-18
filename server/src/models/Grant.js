
const mongoose = require('mongoose');

const grantSchema = new mongoose.Schema({
  subjectType: {
    type: String,
    enum: ['group', 'user'],
    required: true,
  },

  subjectId: {
    type: mongoose.Schema.Types.ObjectId,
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

  expiresAt: {
    type: Date,
    default: null,
  },

  revokedAt: {
    type: Date,
    default: null,
  },

  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
});

// Indexes from the project specification
grantSchema.index({ subjectType: 1, subjectId: 1 });
grantSchema.index({ resourceId: 1 });

module.exports = mongoose.models.Grant || mongoose.model('Grant', grantSchema);
