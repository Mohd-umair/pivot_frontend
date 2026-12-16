import { HttpInterceptorFn } from '@angular/common/http';
import { DOCUMENT, inject } from '@angular/core';

import { ApiUrl } from './api-url';

const XSRF_COOKIE = 'XSRF-TOKEN';
const XSRF_HEADER = 'X-XSRF-TOKEN';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * For requests to OUR API only:
 *  - send the HttpOnly session cookie (withCredentials)
 *  - echo Laravel's XSRF-TOKEN cookie in X-XSRF-TOKEN on state-changing requests
 * Requests to any other host never receive our cookies or token.
 *
 * Angular's built-in XSRF support is disabled in app.config because it skips
 * absolute URLs, which staging/production may use.
 */
export const apiCredentialsInterceptor: HttpInterceptorFn = (req, next) => {
  const api = inject(ApiUrl);
  if (!api.isApiRequest(req.url)) {
    return next(req);
  }

  let headers = req.headers
    .set('X-Requested-With', 'XMLHttpRequest')
    .set('Accept', 'application/json');

  if (!SAFE_METHODS.has(req.method.toUpperCase())) {
    const token = readCookie(inject(DOCUMENT), XSRF_COOKIE);
    if (token) {
      headers = headers.set(XSRF_HEADER, token);
    }
  }

  return next(req.clone({ withCredentials: true, headers }));
};

function readCookie(doc: Document, name: string): string | null {
  const match = doc.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.substring(name.length + 1)) : null;
}
