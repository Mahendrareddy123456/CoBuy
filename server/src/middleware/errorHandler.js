import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode;
  let code = err.code;
  let message = err.message || 'Request failed';

  if (!statusCode) {
    if (err.name === 'ValidationError' || err.name === 'CastError') {
      statusCode = 400;
      code = code || (err.name === 'CastError' ? 'INVALID_ID' : 'VALIDATION_ERROR');
    } else if (err.code === 11000) {
      statusCode = 409;
      code = 'DUPLICATE_KEY';
      const field = Object.keys(err.keyPattern || {})[0];
      message = field ? `Duplicate value for ${field}` : 'Resource already exists';
    } else {
      statusCode = 500;
      code = code || 'INTERNAL_ERROR';
    }
  }

  code = code || 'INTERNAL_ERROR';

  if (statusCode >= 500) {
    logger.error('Unhandled request error', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
      name: err.name,
      message: err.message,
    });
  }

  const payload = {
    success: false,
    requestId: req.id,
    error: {
      code,
      message:
        statusCode >= 500 && env.isProd
          ? 'An unexpected server error occurred'
          : message,
    },
  };

  if (err.details) {
    payload.error.details = err.details;
  }

  if (!env.isProd && statusCode >= 500 && err.stack) {
    payload.error.stack = err.stack;
  }

  res.status(statusCode).json(payload);
}
