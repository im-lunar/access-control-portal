
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },

  name: {
    type: String,
    required: true,
    trim: true,
  },

  status: {
    type: String,
    enum: ['active', 'disabled'],
    default: 'active',
  },

  role: {
    type: String,
    enum: ['user', 'approver', 'admin'],
    default: 'user',
  },

  groupIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Group',
  }],
}, { timestamps: true });

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
