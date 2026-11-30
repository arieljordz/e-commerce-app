import { ApiClientError } from '../services/apiClient.js';

/**
 * Splits an API error into per-field messages (from validation details) and a
 * general message for the form. Server validation is authoritative.
 */
export function toFormErrors(error) {
  if (!(error instanceof ApiClientError)) {
    return { fieldErrors: {}, formError: 'Something went wrong. Please try again.' };
  }
  const fieldErrors = {};
  if (Array.isArray(error.details)) {
    for (const { path, message } of error.details) {
      if (path && !fieldErrors[path]) fieldErrors[path] = message;
    }
  }
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  return {
    fieldErrors,
    formError: hasFieldErrors && error.code === 'VALIDATION_ERROR' ? null : error.message,
  };
}

/** Same as toFormErrors, but empty when there is no error yet. */
export function formErrorsOf(error) {
  return error ? toFormErrors(error) : { fieldErrors: {}, formError: null };
}
