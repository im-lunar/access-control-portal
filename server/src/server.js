const app = require('./app');
const connectDb = require('./config/db');
const env = require('./config/env');
const { startSweeper } = require('./services/sweeperService');

async function startServer() {
  try {
    // Connect to MongoDB before accepting requests
    await connectDb(env.MONGO_URI);

    startSweeper();

    // Start the HTTP server
    app.listen(env.PORT, () => {
      console.log(`Server running on port ${env.PORT}`);
      console.log(`Environment: ${env.NODE_ENV}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

startServer();