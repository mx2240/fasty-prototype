const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export class ApiClientError extends Error {
  constructor(message, { status = 0, details } = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.details = details;
  }
}

export class ApiTimeoutError extends ApiClientError {
  constructor(timeoutMs) {
    super(`The FASTY API request timed out after ${timeoutMs / 1000} seconds. Its result may still have been processed.`, { status: 0 });
    this.name = 'ApiTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

export async function apiRequest(path, {
  method = 'GET',
  body,
  demoToken,
  demoAccessKey,
  idempotencyKey,
  signal,
  timeoutMs
} = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (demoToken) headers['x-demo-token'] = demoToken;
  if (demoAccessKey) headers['x-demo-access-key'] = demoAccessKey;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const hasTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0;
  const controller = hasTimeout ? new AbortController() : null;
  let timedOut = false;
  let timeoutId;
  let response;
  let payload;

  const abortFromCaller = () => controller?.abort(signal?.reason);
  if (controller && signal) {
    if (signal.aborted) abortFromCaller();
    else signal.addEventListener('abort', abortFromCaller, { once: true });
  }

  try {
    if (hasTimeout) {
      timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    }

    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller?.signal || signal,
      cache: 'no-store'
    });

    try {
      payload = await response.json();
    } catch (err) {
      if (timedOut || err?.name === 'AbortError') throw err;
      payload = null;
    }

    if (timedOut) throw new ApiTimeoutError(timeoutMs);
    if (!response.ok) {
      throw new ApiClientError(payload?.error?.message || `Request failed (${response.status})`, {
        status: response.status,
        details: payload?.error?.details
      });
    }

    return payload;
  } catch (err) {
    if (timedOut) throw new ApiTimeoutError(timeoutMs);
    if (err instanceof ApiClientError || err?.name === 'AbortError') throw err;
    throw new ApiClientError('Cannot reach the FASTY API. Is the backend running?');
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (controller && signal) signal.removeEventListener('abort', abortFromCaller);
  }
}
