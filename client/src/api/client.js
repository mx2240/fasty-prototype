const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export class ApiClientError extends Error {
  constructor(message, { status = 0, details } = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest(path, { method = 'GET', body, demoToken, demoAccessKey, idempotencyKey, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (demoToken) headers['x-demo-token'] = demoToken;
  if (demoAccessKey) headers['x-demo-access-key'] = demoAccessKey;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
      cache: 'no-store'
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiClientError('Cannot reach the FASTY API. Is the backend running?');
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiClientError(payload?.error?.message || `Request failed (${response.status})`, {
      status: response.status,
      details: payload?.error?.details
    });
  }

  return payload;
}
