import { Injectable, inject } from '@angular/core';

import { APP_CONFIG } from '../config/app-config';

/**
 * The ONLY place API URLs are built. Components and services never
 * hard-code a host or path prefix.
 */
@Injectable({ providedIn: 'root' })
export class ApiUrl {
  private readonly base = inject(APP_CONFIG).apiBaseUrl;

  /** e.g. to('auth/me') -> '/api/v1/auth/me' */
  to(path: string): string {
    return `${this.base}/${path.replace(/^\/+/, '')}`;
  }

  /** Sanctum's CSRF endpoint lives beside /api, on the same host. */
  sanctumCsrfCookie(): string {
    const apiRoot = this.base.replace(/\/api(\/v\d+)?$/, '');
    return `${apiRoot}/sanctum/csrf-cookie`;
  }

  /** True when a request targets our own API (so credentials/XSRF may be attached). */
  isApiRequest(url: string): boolean {
    return url === this.base || url.startsWith(`${this.base}/`) || url === this.sanctumCsrfCookie();
  }
}
