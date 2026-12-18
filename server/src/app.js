const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const errorHandler = require('./middleware/errorHandler');
const AppError = require('./utils/AppError');
const env = require('./config/env');
const routes = require('./routes');

const app = express();

app.use(helmet());  // Security headers
app.use(cors({ origin: env.CLIENT_ORIGIN }));
app.use(express.json());

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Access Control Portal API is running',
  });
});

app.use(routes);

// Handle unknown routes
app.use((req, res, next) => {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`));
});

// Centralized error handler
app.use(errorHandler);

module.exports = app;