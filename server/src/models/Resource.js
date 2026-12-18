
const mongoose = require('mongoose');

const resourceSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },

  address: {
    type: String,
    required: true,
    trim: true,
  },

  environment: {
    type: String,
    enum: ['dev', 'staging', 'prod'],
    required: true,
  },

  maxDurationMinutes: {
    type: Number,
    required: true,
    min: 1,
    validate: Number.isInteger,
  },

  status: {
    type: String,
    enum: ['active', 'disabled'],
    default: 'active',
  },
});

module.exports = mongoose.models.Resource || mongoose.model('Resource', resourceSchema);
