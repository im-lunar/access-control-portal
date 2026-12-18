const AppError = require('../utils/AppError');

function validate(schema, property = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[property]);

    if (!result.success) {
      return next(
        new AppError(
          400,
          'Validation failed',
          result.error.issues
        )
      );
    }

    req[property] = result.data;

    next();
  };
}

module.exports = validate;