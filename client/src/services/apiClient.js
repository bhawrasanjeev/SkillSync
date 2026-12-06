const API_BASE_URL = '/api/v1';

/**
 * Error raised by centralized Fetch API requests with normalized backend codes.
 */
export class ApiError extends Error {
  constructor(message, { status = 0, code = 'REQUEST_FAILED', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Execute an HTTP request against the SkillSync API using same-origin cookies.
 */
export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {}, signal } = options;
  const requestHeaders = { ...headers };

  const config = {
    method,
    credentials: 'include',
    headers: requestHeaders,
    signal,
  };

  if (body !== undefined) {
    if (body instanceof FormData) {
      // Never set multipart Content-Type manually so Fetch includes the boundary parameter.
      delete requestHeaders['Content-Type'];
      delete requestHeaders['content-type'];
      config.body = body;
    } else {
      requestHeaders['Content-Type'] = 'application/json';
      config.body = JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, config);
  } catch (networkError) {
    if (networkError?.name === 'AbortError') {
      throw networkError;
    }
    throw new ApiError('Unable to reach the server. Please check your connection.', {
      status: 0,
      code: 'NETWORK_ERROR',
    });
  }

  if (response.status === 204) {
    return null;
  }

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const apiErr = payload?.error;
    throw new ApiError(
      apiErr?.message || `Request failed with status ${response.status}`,
      {
        status: response.status,
        code: apiErr?.code || 'HTTP_ERROR',
        details: apiErr?.details ?? null,
      },
    );
  }

  if (payload === null) {
    return null;
  }

  return payload.data !== undefined ? payload.data : payload;
}

export const apiGet = (path, options = {}) =>
  apiRequest(path, { ...options, method: 'GET' });

export const apiPost = (path, body, options = {}) =>
  apiRequest(path, { ...options, method: 'POST', body });

export const apiPut = (path, body, options = {}) =>
  apiRequest(path, { ...options, method: 'PUT', body });

export const apiPatch = (path, body, options = {}) =>
  apiRequest(path, { ...options, method: 'PATCH', body });

export const apiDelete = (path, options = {}) =>
  apiRequest(path, { ...options, method: 'DELETE' });
