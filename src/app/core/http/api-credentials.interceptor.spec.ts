import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
  withNoXsrfProtection,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { APP_CONFIG, parseAppConfig } from '../config/app-config';
import { apiCredentialsInterceptor } from './api-credentials.interceptor';

describe('apiCredentialsInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: APP_CONFIG,
          useValue: parseAppConfig({
            apiBaseUrl: '/api/v1',
            scanBaseUrl: 'http://localhost:4200/s',
            envName: 'development',
            logLevel: 'debug',
            sentryDsn: null,
            featureFlags: {},
            sessionIdleTimeoutMinutes: 60,
          }),
        },
        provideHttpClient(withNoXsrfProtection(), withInterceptors([apiCredentialsInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(DOCUMENT).cookie = 'XSRF-TOKEN=abc%3D123';
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('sends cookies and the XSRF token to our API on writes', () => {
    http.post('/api/v1/auth/logout', {}).subscribe();
    const req = backend.expectOne('/api/v1/auth/logout');
    expect(req.request.withCredentials).toBe(true);
    expect(req.request.headers.get('X-XSRF-TOKEN')).toBe('abc=123');
    req.flush({});
  });

  it('does not send the XSRF token on reads', () => {
    http.get('/api/v1/auth/me').subscribe();
    const req = backend.expectOne('/api/v1/auth/me');
    expect(req.request.headers.has('X-XSRF-TOKEN')).toBe(false);
    req.flush({});
  });

  it('never attaches credentials or the token to other hosts', () => {
    http.post('https://evil.example/collect', {}).subscribe();
    const req = backend.expectOne('https://evil.example/collect');
    expect(req.request.withCredentials).toBe(false);
    expect(req.request.headers.has('X-XSRF-TOKEN')).toBe(false);
    req.flush({});
  });
});
