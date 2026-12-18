
const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },

  expiresAt: {
    type: Date,
    required: true,
  },

  revokedAt: {
    type: Date,
    default: null,
  },

  userAgent: {
    type: String,
    default: null,
  },

  ip: {
    type: String,
    default: null,
  },
}, { timestamps: true });

// Index specified in the project plan
sessionSchema.index({ userId: 1 });

module.exports = mongoose.models.Session || mongoose.model('Session', sessionSchema);
