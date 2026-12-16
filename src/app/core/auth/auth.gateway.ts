import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';

import { ApiUrl } from '../http/api-url';
import { ChangePasswordPayload, CurrentUser, LoginCredentials } from './auth.models';

interface DataEnvelope<T> {
  readonly data: T;
}

/**
 * Abstraction over the auth API (Dependency Inversion): AuthService depends
 * on this class, and tests or a future SSO provider can supply another.
 */
export abstract class AuthGateway {
  abstract login(credentials: LoginCredentials): Observable<CurrentUser>;
  abstract logout(): Observable<void>;
  abstract me(): Observable<CurrentUser>;
  abstract changePassword(payload: ChangePasswordPayload): Observable<CurrentUser>;
}

/** Laravel Sanctum SPA cookie auth over HTTP. */
@Injectable()
export class HttpAuthGateway extends AuthGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  login(credentials: LoginCredentials): Observable<CurrentUser> {
    // Sanctum: fetch the XSRF-TOKEN cookie first, then post credentials.
    return this.http.get<unknown>(this.url.sanctumCsrfCookie()).pipe(
      switchMap(() =>
        this.http.post<DataEnvelope<CurrentUser>>(this.url.to('auth/login'), credentials),
      ),
      map((res) => res.data),
    );
  }

  logout(): Observable<void> {
    return this.http.post<unknown>(this.url.to('auth/logout'), {}).pipe(map(() => undefined));
  }

  me(): Observable<CurrentUser> {
    return this.http
      .get<DataEnvelope<CurrentUser>>(this.url.to('auth/me'))
      .pipe(map((res) => res.data));
  }

  changePassword(payload: ChangePasswordPayload): Observable<CurrentUser> {
    return this.http
      .put<DataEnvelope<CurrentUser>>(this.url.to('auth/password'), payload)
      .pipe(map((res) => res.data));
  }
}
