import { TestBed } from '@angular/core/testing';
import { CanMatchFn, Route, Routes } from '@angular/router';
import { Observable, firstValueFrom, isObservable, of } from 'rxjs';

import { routes } from './app.routes';
import { AuthGateway } from './core/auth/auth.gateway';
import { CurrentUser, Permission } from './core/auth/auth.models';
import { ADMIN_ROUTES } from './features/admin/admin.routes';
import { EMPLOYEE_ROUTES } from './features/employees/employees.routes';
import { NAVIGATION } from './layout/navigation';

/** Every page address with all the guards on the way to it. */
function pages(list: Routes, prefix = '', guards: unknown[] = []): Map<string, unknown[]> {
  const lazy: Record<string, Routes> = { employees: EMPLOYEE_ROUTES, admin: ADMIN_ROUTES };
  const found = new Map<string, unknown[]>();
  for (const r of list as Route[]) {
    const path = [prefix, r.path].filter(Boolean).join('/');
    const own = [
      ...guards,
      ...(r.canMatch ?? []),
      ...(path === 'scan' ? (r.canActivate ?? []) : []),
    ];
    const children = r.children ?? (r.loadChildren ? lazy[path] : null);
    if (children) pages(children, path, own).forEach((g, p) => found.set(p, g));
    else if (r.loadComponent) found.set(path, own);
  }
  return found;
}

/** The addresses a user with these (company-wide) permissions can open by typing them. */
async function openPages(permissions: Permission[]): Promise<string[]> {
  const me = {
    permissions: { all: permissions, company_wide: permissions, projects: [] },
  } as unknown as CurrentUser;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: AuthGateway, useValue: { me: () => of(me) } }],
  });

  const open: string[] = [];
  for (const [path, guards] of pages(routes)) {
    let allowed = true;
    for (const guard of guards) {
      const result = TestBed.runInInjectionContext(() =>
        (guard as CanMatchFn)({} as Route, [], { url: `/${path}` } as never),
      );
      const value = isObservable(result)
        ? await firstValueFrom(result as Observable<unknown>)
        : await result;
      allowed &&= value === true;
    }
    if (allowed) open.push(path);
  }
  return open;
}

const NAV_ITEMS = NAVIGATION.flatMap((s) => s.items);
// hse.edit is on no sidebar link, but must not open a PPE page either.
const ALL: Permission[] = [
  ...new Set([...NAV_ITEMS.flatMap((i) => i.permissions), 'hse.edit' as const]),
];

describe('pages opened by typing the address', () => {
  it.each(NAV_ITEMS.map((i) => [i.route, i] as const))(
    '%s opens only with the permission of its sidebar link',
    async (route, item) => {
      const under = (path: string) => `/${path}`.startsWith(route);

      expect((await openPages([...item.permissions])).some(under)).toBe(true);

      const others = ALL.filter((p) => !item.permissions.includes(p));
      expect((await openPages(others)).filter(under)).toEqual([]);
    },
  );

  it('opens nothing outside their menu for an HSE user', async () => {
    const hse: Permission[] = ['employees.view', 'hse.view', 'hse.edit'];

    expect((await openPages(hse)).sort()).toEqual(
      [
        '**',
        'certificates',
        'change-password',
        'dashboard',
        'employees',
        'employees/:id',
        'forbidden',
        'incidents',
        'incidents/:id',
        'incidents/new',
        'inductions',
        'login',
        's/:code',
      ].sort(),
    );
  });
});

describe('the first page', () => {
  it.each([
    [['employees.view', 'manpower.team'], '/dashboard'],
    [['manpower.team', 'manpower.approve'], '/manpower/team'],
    [['manpower.approve'], '/manpower/approvals'],
    [['manpower.correct', 'manpower.view'], '/manpower/problems'],
    [['manpower.absent', 'manpower.view'], '/manpower/report'],
  ] as [Permission[], string][])('%s starts on %s', async (permissions, url) => {
    await openPages(permissions); // sets up the signed-in user
    const start = routes.flatMap((r) => r.children ?? []).find((r) => r.path === '');
    const redirect = start?.redirectTo as unknown as () => Observable<string>;
    const result = TestBed.runInInjectionContext(() => redirect());
    expect(await firstValueFrom(result)).toBe(url);
  });
});
