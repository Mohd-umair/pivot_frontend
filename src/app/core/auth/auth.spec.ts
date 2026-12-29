import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';

import { authGuard, companyWideGuard, permissionGuard, safeReturnUrl } from './auth.guards';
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
    all: ['employees.list.view', 'safety.inductions.edit'],
    company_wide: ['employees.list.view'],
    projects: [
      { id: 'P1', code: 'P172C', name: 'Villas', permissions: ['safety.inductions.edit'] },
    ],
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
    expect(auth.can('employees.list.view', 'ANY')).toBe(true);
  });

  it('scopes project permissions to that project', () => {
    expect(auth.can('safety.inductions.edit', 'P1')).toBe(true);
    expect(auth.can('safety.inductions.edit', 'P2')).toBe(false);
    expect(auth.can('safety.inductions.edit')).toBe(true); // anywhere
  });

  it('denies everything after the session is cleared', () => {
    auth.clearSession();
    expect(auth.can('employees.list.view')).toBe(false);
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

@Component({ template: '' })
class Blank {}

describe('guards on a link opened directly', () => {
  async function open(url: string, me: () => Observable<CurrentUser>): Promise<string> {
    class Gateway extends FakeGateway {
      override me(): Observable<CurrentUser> {
        return me();
      }
    }
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthGateway, useClass: Gateway },
        provideRouter([
          { path: 'login', component: Blank },
          {
            path: '',
            canActivate: [authGuard],
            children: [
              {
                path: 'employees/:id',
                canMatch: [permissionGuard('employees.list.view')],
                component: Blank,
              },
              {
                path: 'imports',
                canMatch: [companyWideGuard('employees.list.import')],
                component: Blank,
              },
              { path: 'forbidden', component: Blank },
              { path: '**', component: Blank },
            ],
          },
        ]),
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    return TestBed.inject(Router).url;
  }

  const signedOut = () => throwError(() => new Error('401'));

  it('sends a signed-out user to login, keeping the link they opened', async () => {
    expect(await open('/employees/01ABC', signedOut)).toBe('/login?returnUrl=%2Femployees%2F01ABC');
  });

  it('does the same for a company-wide page', async () => {
    expect(await open('/imports', signedOut)).toBe('/login?returnUrl=%2Fimports');
  });

  it('opens the page for a signed-in user who holds the permission', async () => {
    expect(await open('/employees/01ABC', () => of(user))).toBe('/employees/01ABC');
  });

  it('shows No access to a signed-in user without the permission', async () => {
    expect(await open('/imports', () => of(user))).toBe('/forbidden');
  });
});
