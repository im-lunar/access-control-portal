
const mongoose = require('mongoose');

const otpCodeSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },

  codeHash: {
    type: String,
    required: true,
  },

  expiresAt: {
    type: Date,
    required: true,
  },

  attempts: {
    type: Number,
    default: 0,
    min: 0,
  },

  usedAt: {
    type: Date,
    default: null,
  },
}, { timestamps: true });

otpCodeSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.models.OtpCode || mongoose.model('OtpCode', otpCodeSchema);
