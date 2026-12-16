import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';

import { safeReturnUrl } from './auth.guards';
import { AuthGateway } from './auth.gateway';
import { CurrentUser } from './auth.models';
import { AuthService } from './auth.service';

const user: CurrentUser = {
  id: '01JTEST',
  name: 'Site HSE',
  email: 'hse@pivot.test',
  must_change_password: false,
  last_login_at: null,
  permissions: {
    all: ['employees.view', 'hse.edit'],
    company_wide: ['employees.view'],
    projects: [{ id: 'P1', code: 'P172C', name: 'Villas', permissions: ['hse.edit'] }],
  },
};

class FakeGateway extends AuthGateway {
  login(): Observable<CurrentUser> {
    return of(user);
  }
  logout(): Observable<void> {
    return of(undefined);
  }
  me(): Observable<CurrentUser> {
    return of(user);
  }
  changePassword(): Observable<CurrentUser> {
    return of(user);
  }
}

describe('AuthService.can', () => {
  let auth: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: AuthGateway, useClass: FakeGateway }],
    });
    auth = TestBed.inject(AuthService);
    auth.login({ email: 'x', password: 'y' }).subscribe();
  });

  it('applies company-wide permissions to every project', () => {
    expect(auth.can('employees.view', 'ANY')).toBe(true);
  });

  it('scopes project permissions to that project', () => {
    expect(auth.can('hse.edit', 'P1')).toBe(true);
    expect(auth.can('hse.edit', 'P2')).toBe(false);
    expect(auth.can('hse.edit')).toBe(true); // anywhere
  });

  it('denies everything after the session is cleared', () => {
    auth.clearSession();
    expect(auth.can('employees.view')).toBe(false);
  });
});

describe('safeReturnUrl (open-redirect protection)', () => {
  it.each([
    ['/dashboard', '/dashboard'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['/login?returnUrl=/x', '/'],
    [null, '/'],
  ])('%s -> %s', (input, expected) => {
    expect(safeReturnUrl(input)).toBe(expected);
  });
});
