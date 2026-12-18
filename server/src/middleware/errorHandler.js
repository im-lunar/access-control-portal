const AppError = require('../utils/AppError');

function errorHandler(err, req, res, next) {
  const isOperationalError = err instanceof AppError;

  const status = isOperationalError ? err.status : 500;

  const message = isOperationalError
    ? err.message
    : 'Internal server error';

  const details = isOperationalError
    ? err.details ?? null
    : null;

  // Log unexpected errors for debugging.
  if (!isOperationalError) {
    console.error(err);
  }

  res.status(status).json({
    error: message,
    details,
  });
}

module.exports = errorHandler;