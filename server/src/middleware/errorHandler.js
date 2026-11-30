import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.js';

function toApiError(err) {
  if (err instanceof ApiError) return err;

  if (err instanceof ZodError) {
    return ApiError.validation(
      err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }

  // Errors raised by express.json() / body-parser.
  if (err?.type === 'entity.parse.failed') {
    return new ApiError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  }
  if (err?.type === 'entity.too.large') {
    return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }

  return null;
}

// Express identifies error middleware by its four-argument signature.
export function errorHandler(err, req, res, _next) {
  const apiError = toApiError(err);
  const status = apiError?.status ?? 500;

  if (status >= 500) {
    req.log?.error({ err }, 'Unhandled error');
  }

  const body = {
    error: {
      code: apiError?.code ?? 'INTERNAL_ERROR',
      message: apiError?.message ?? 'Something went wrong. Please try again later.',
      requestId: req.id,
    },
  };
  if (apiError?.details !== undefined) body.error.details = apiError.details;

  res.status(status).json(body);
}
