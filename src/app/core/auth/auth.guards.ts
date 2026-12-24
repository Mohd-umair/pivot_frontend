import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { map } from 'rxjs';

import { AuthService } from './auth.service';
import { Permission } from './auth.models';

/** Signed-in users only; otherwise go to /login and come back afterwards. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  return auth.ensureSession().pipe(
    map((ok) => {
      if (!ok) return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
      if (auth.mustChangePassword() && !state.url.startsWith('/change-password')) {
        return router.createUrlTree(['/change-password']);
      }
      return true;
    }),
  );
};

/** The login page is for signed-out users only. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.ensureSession().pipe(map((ok) => (ok ? router.createUrlTree(['/']) : true)));
};

/**
 * Route needs at least one of the permissions (on any project).
 * UX only: the API enforces the same permission on every call.
 *
 * A signed-out user is let through here: the shell's authGuard (canActivate,
 * which runs after matching) then sends them to /login with the full link as
 * returnUrl. Sending them to /forbidden instead would lose the link they opened.
 */
export function permissionGuard(...permissions: Permission[]): CanMatchFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth
      .ensureSession()
      .pipe(
        map((ok) =>
          !ok || auth.canAny(permissions) ? true : router.createUrlTree(['/forbidden']),
        ),
      );
  };
}

/** Route needs the permission on ALL projects (company-wide grant). */
export function companyWideGuard(permission: Permission): CanMatchFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth.ensureSession().pipe(
      // Signed out: let authGuard send them to /login with this link (see permissionGuard).
      map((ok) =>
        !ok || auth.canCompanyWide(permission) ? true : router.createUrlTree(['/forbidden']),
      ),
    );
  };
}

/**
 * Only same-app paths are accepted as a post-login redirect, so a crafted
 * link like /login?returnUrl=https://evil.example cannot send users away.
 */
export function safeReturnUrl(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\'))
    return '/';
  if (value.startsWith('/login')) return '/';
  return value;
}
