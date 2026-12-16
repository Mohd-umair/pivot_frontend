import { HttpErrorResponse } from '@angular/common/http';

/**
 * A safe, user-facing message from an API error: the first validation error,
 * else the server's message for 4xx business-rule errors, else the fallback.
 * Server 5xx details are never shown.
 */
export function apiErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.',
) {
  if (!(err instanceof HttpErrorResponse)) return fallback;
  if (err.status === 0) return 'Cannot reach the server. Check your connection.';
  if (err.status === 403) return 'You do not have permission to do this.';
  if (err.status === 404) return 'This record no longer exists.';
  if (err.status === 429) return 'Too many requests. Please wait a moment and try again.';
  if (err.status >= 500) return fallback;

  const body = err.error as { message?: unknown; errors?: Record<string, unknown> } | null;
  const firstFieldError = Object.values(body?.errors ?? {})
    .flat()
    .find((m): m is string => typeof m === 'string');
  if (firstFieldError) return firstFieldError;
  return typeof body?.message === 'string' ? body.message : fallback;
}

/** Field name -> first validation message, for mapping 422s onto form controls. */
export function apiFieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof HttpErrorResponse) || err.status !== 422) return {};
  const errors = (err.error as { errors?: Record<string, unknown> } | null)?.errors ?? {};
  const out: Record<string, string> = {};
  for (const [field, messages] of Object.entries(errors)) {
    const first = Array.isArray(messages) ? messages.find((m) => typeof m === 'string') : null;
    if (typeof first === 'string') out[field] = first;
  }
  return out;
}
