import { badRequest } from '../utils/ApiError.js';

/** Validates and strips unknown fields using a Zod object schema. */
export function validate(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse({
      body: req.body ?? {},
      query: req.query ?? {},
      params: req.params ?? {}
    });

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message
      }));
      return next(badRequest('Validation failed', details));
    }

    req.validated = result.data;
    return next();
  };
}
