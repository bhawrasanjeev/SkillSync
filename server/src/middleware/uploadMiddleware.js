import multer from 'multer';
import { AppError } from '../middleware/errorHandler.js';
import { PDF_MAX_BYTES } from '../models/resourceModel.js';

const uploadEngine = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: PDF_MAX_BYTES,
    files: 1,
    fields: 10,
    parts: 12,
    fieldNameSize: 100,
    fieldSize: 2048,
  },
});

const singleFileParser = uploadEngine.single('file');

function mapUploadParseError(err) {
  if (err instanceof AppError) {
    return err;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return new AppError(
        400,
        'FILE_TOO_LARGE',
        `Uploaded file exceeds the maximum allowed size (${PDF_MAX_BYTES} bytes)`,
      );
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return new AppError(
        400,
        'VALIDATION_ERROR',
        'Exactly one file under field name "file" is permitted',
      );
    }
    return new AppError(400, 'VALIDATION_ERROR', `Invalid multipart upload: ${err.code}`);
  }
  return new AppError(400, 'VALIDATION_ERROR', 'Malformed multipart upload payload');
}

/**
 * Parse multipart/form-data ONLY when the request Content-Type is multipart/form-data;
 * pass JSON requests cleanly through to controller validation. Must run AFTER auth, RBAC, and rate limiters.
 */
export function optionalSingleResourceUpload(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return next();
  }
  return singleFileParser(req, res, (err) => {
    if (err) {
      return next(mapUploadParseError(err));
    }
    return next();
  });
}

/**
 * Require multipart/form-data with strictly one file under field name "file".
 * Must run AFTER auth, RBAC, CSRF origin checks, and upload rate limiters.
 */
export function requireSingleFileUpload(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return next(
      new AppError(400, 'VALIDATION_ERROR', 'Binary file upload requires multipart/form-data'),
    );
  }
  return singleFileParser(req, res, (err) => {
    if (err) {
      return next(mapUploadParseError(err));
    }
    return next();
  });
}
