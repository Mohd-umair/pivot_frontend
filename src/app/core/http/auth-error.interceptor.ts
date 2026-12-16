import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { ApiUrl } from './api-url';

/**
 * Central handling of auth failures from our API:
 *  401 / 419 -> session gone: clear local state, go to login (keep return URL)
 *  403 password_change_required -> force the change-password screen
 */
export const authErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const api = inject(ApiUrl);
  const auth = inject(AuthService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && api.isApiRequest(req.url)) {
        const isAuthCall = req.url.endsWith('/auth/login') || req.url.endsWith('/auth/me');

        if ((error.status === 401 || error.status === 419) && !isAuthCall) {
          auth.clearSession();
          void router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
        }

        if (
          error.status === 403 &&
          (error.error as { code?: string } | null)?.code === 'password_change_required'
        ) {
          void router.navigate(['/change-password']);
        }
      }
      return throwError(() => error);
    }),
  );
};
