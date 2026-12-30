import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export function errorHandler(err, _req, res, _next) {
  let statusCode = 500;
  let message = 'Internal server error';
  let details;

  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    details = err.details;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    message = 'Validation failed';
    details = err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
  } else if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = 'Invalid data provided';
    details = err.message;
  } else if (err.code === 11000) {
    statusCode = 409;
    message = 'A record with these details already exists';
  } else if (err.code === 'MEMORY_TRANSACTION_CONFLICT') {
    statusCode = 409;
    message = 'The resource changed concurrently; please retry the request';
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON request body';
  }

  if (statusCode >= 500 && env.nodeEnv !== 'test') {
    console.error('[error]', err);
  }

  return res.status(statusCode).json({
    success: false,
    error: {
      message,
      ...(details ? { details } : {})
    }
  });
}
