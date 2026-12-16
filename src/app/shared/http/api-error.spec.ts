import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { apiErrorMessage, apiFieldErrors } from './api-error';

const err = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

describe('apiErrorMessage', () => {
  it('shows the business-rule message of a 422', () => {
    expect(
      apiErrorMessage(err(422, { message: 'At least one active Super Admin must remain.' })),
    ).toBe('At least one active Super Admin must remain.');
  });

  it('prefers the first field error', () => {
    expect(
      apiErrorMessage(
        err(422, { message: 'The given data was invalid.', errors: { email: ['Taken.'] } }),
      ),
    ).toBe('Taken.');
  });

  it('never leaks server error details', () => {
    expect(apiErrorMessage(err(500, { message: 'SQLSTATE[42S02] secret' }), 'Failed.')).toBe(
      'Failed.',
    );
  });

  it('has friendly messages for 0 / 403 / 404 / 429', () => {
    expect(apiErrorMessage(err(0))).toMatch(/reach the server/);
    expect(apiErrorMessage(err(403))).toMatch(/permission/);
    expect(apiErrorMessage(err(404))).toMatch(/no longer exists/);
    expect(apiErrorMessage(err(429))).toMatch(/Too many/);
  });

  it('falls back for non-HTTP errors', () => {
    expect(apiErrorMessage(new Error('boom'), 'Fallback')).toBe('Fallback');
  });
});

describe('apiFieldErrors', () => {
  it('maps the first message per field, only for 422', () => {
    expect(
      apiFieldErrors(err(422, { errors: { name: ['Too short.', 'x'], email: ['Bad.'] } })),
    ).toEqual({
      name: 'Too short.',
      email: 'Bad.',
    });
    expect(apiFieldErrors(err(400, { errors: { name: ['x'] } }))).toEqual({});
  });
});
