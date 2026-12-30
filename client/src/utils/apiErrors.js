export function normalizeApiError(error) {
  const status = Number(error?.status || 0);
  if (status === 401) {
    return 'Your demo session has expired or is invalid. Select a demo profile and try again.';
  }
  if (status === 403) {
    return 'You do not own or are not authorized to access this resource.';
  }
  if (status === 404) {
    return 'The requested order or resource could not be found.';
  }
  if (status === 409) {
    return error?.message || 'The order changed before this action could be completed.';
  }
  if (status === 0) {
    return 'Cannot reach the FASTY API. Check the connection and retry.';
  }
  return error?.message || 'The request could not be completed. Please try again.';
}

export function isSessionExpired(error) {
  return Number(error?.status || 0) === 401;
}
