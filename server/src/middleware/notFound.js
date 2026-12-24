import { notFound } from '../utils/ApiError.js';

export function apiNotFound(req, _res, next) {
  next(notFound(`API route not found: ${req.method} ${req.originalUrl}`));
}
