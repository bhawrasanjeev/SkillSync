const ALLOWED_NODE_ENVS = new Set(['development', 'test', 'production']);
const COOKIE_NAME_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;

/**
 * Validate and normalize server environment variables without exposing secret values.
 */
export function loadConfig(envSource = process.env) {
  const errors = [];

  const nodeEnv = (envSource.NODE_ENV || 'development').trim();
  if (!ALLOWED_NODE_ENVS.has(nodeEnv)) {
    errors.push('NODE_ENV must be one of development, test, or production.');
  }

  const rawPort = envSource.PORT ?? '5001';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be an integer between 1 and 65535.');
  }

  const mongodbUri = typeof envSource.MONGODB_URI === 'string' ? envSource.MONGODB_URI.trim() : '';
  if (!mongodbUri) {
    errors.push('MONGODB_URI is required.');
  } else if (!/^mongodb(\+srv)?:\/\//.test(mongodbUri)) {
    errors.push('MONGODB_URI must begin with mongodb:// or mongodb+srv://.');
  }

  const clientOrigin = (envSource.CLIENT_ORIGIN || 'http://localhost:5173').trim();
  try {
    const parsedOrigin = new URL(clientOrigin);
    if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
      errors.push('CLIENT_ORIGIN must use http or https.');
    }
  } catch {
    errors.push('CLIENT_ORIGIN must be a valid URL.');
  }

  const rawTimeout = envSource.DB_CONNECT_TIMEOUT_MS ?? '5000';
  const dbConnectTimeoutMs = Number(rawTimeout);
  if (!Number.isInteger(dbConnectTimeoutMs) || dbConnectTimeoutMs < 500 || dbConnectTimeoutMs > 30000) {
    errors.push('DB_CONNECT_TIMEOUT_MS must be an integer between 500 and 30000.');
  }

  const sessionCookieName = (envSource.SESSION_COOKIE_NAME || 'skillsync_session').trim();
  if (!COOKIE_NAME_PATTERN.test(sessionCookieName)) {
    errors.push('SESSION_COOKIE_NAME must be 3-64 characters of letters, numbers, underscores, or hyphens.');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid server configuration: ${errors.join(' ')}`);
  }

  return Object.freeze({
    nodeEnv,
    port,
    mongodbUri,
    clientOrigin: new URL(clientOrigin).origin,
    dbConnectTimeoutMs,
    sessionCookieName,
  });
}
