const mongoose = require('mongoose');

async function connectDb(uri) {
  if (!uri) {
    throw new Error('MongoDB URI is required');
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  return mongoose.connection;
}

module.exports = connectDb;
