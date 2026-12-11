const ALLOWED_NODE_ENVS = new Set(['development', 'test', 'production']);
const COOKIE_NAME_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;
const CLOUDINARY_ENV_PATTERN = /^[a-z0-9][a-z0-9_-]{1,31}$/;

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

  const youtubeApiKey =
    typeof envSource.YOUTUBE_API_KEY === 'string' ? envSource.YOUTUBE_API_KEY.trim() : '';

  const rawYoutubeTimeout = envSource.YOUTUBE_TIMEOUT_MS ?? '5000';
  const youtubeTimeoutMs = Number(rawYoutubeTimeout);
  if (!Number.isInteger(youtubeTimeoutMs) || youtubeTimeoutMs < 500 || youtubeTimeoutMs > 15000) {
    errors.push('YOUTUBE_TIMEOUT_MS must be an integer between 500 and 15000.');
  }

  const cloudinaryCloudName =
    typeof envSource.CLOUDINARY_CLOUD_NAME === 'string'
      ? envSource.CLOUDINARY_CLOUD_NAME.trim()
      : '';
  const cloudinaryApiKey =
    typeof envSource.CLOUDINARY_API_KEY === 'string' ? envSource.CLOUDINARY_API_KEY.trim() : '';
  const cloudinaryApiSecret =
    typeof envSource.CLOUDINARY_API_SECRET === 'string'
      ? envSource.CLOUDINARY_API_SECRET.trim()
      : '';
  const rawCloudinaryEnv =
    typeof envSource.CLOUDINARY_ENV === 'string' && envSource.CLOUDINARY_ENV.trim()
      ? envSource.CLOUDINARY_ENV.trim().toLowerCase()
      : nodeEnv;
  if (!CLOUDINARY_ENV_PATTERN.test(rawCloudinaryEnv)) {
    errors.push(
      'CLOUDINARY_ENV must be 2-32 lowercase alphanumeric, underscore, or hyphen characters.',
    );
  }

  const rawCloudinaryTimeout = envSource.CLOUDINARY_TIMEOUT_MS ?? '10000';
  const cloudinaryTimeoutMs = Number(rawCloudinaryTimeout);
  if (
    !Number.isInteger(cloudinaryTimeoutMs) ||
    cloudinaryTimeoutMs < 1000 ||
    cloudinaryTimeoutMs > 30000
  ) {
    errors.push('CLOUDINARY_TIMEOUT_MS must be an integer between 1000 and 30000.');
  }

  const firebaseProjectId =
    typeof envSource.FIREBASE_PROJECT_ID === 'string'
      ? envSource.FIREBASE_PROJECT_ID.trim()
      : '';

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
    youtubeApiKey,
    youtubeTimeoutMs,
    cloudinaryCloudName,
    cloudinaryApiKey,
    cloudinaryApiSecret,
    cloudinaryEnv: rawCloudinaryEnv,
    cloudinaryTimeoutMs,
    firebaseProjectId,
  });
}
