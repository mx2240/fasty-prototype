export function sendSuccess(res, { data = null, message, meta = undefined, statusCode = 200 }) {
  const payload = { success: true };
  if (message) payload.message = message;
  if (data !== null) payload.data = data;
  if (meta) payload.meta = meta;
  return res.status(statusCode).json(payload);
}
