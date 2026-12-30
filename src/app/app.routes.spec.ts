import { TestBed } from '@angular/core/testing';
import { CanMatchFn, Route, Routes } from '@angular/router';
import { Observable, firstValueFrom, isObservable, of } from 'rxjs';

import { routes } from './app.routes';
import { AuthGateway } from './core/auth/auth.gateway';
import { CurrentUser, Permission } from './core/auth/auth.models';
import { ADMIN_ROUTES } from './features/admin/admin.routes';
import { PROJECT_ROUTES } from './features/admin/projects/projects.routes';
import { EMPLOYEE_ROUTES } from './features/employees/employees.routes';
import { NAVIGATION } from './layout/navigation';

/** Every page address with all the guards on the way to it. */
function pages(list: Routes, prefix = '', guards: unknown[] = []): Map<string, unknown[]> {
  const lazy: Record<string, Routes> = {
    employees: EMPLOYEE_ROUTES,
    admin: ADMIN_ROUTES,
    projects: PROJECT_ROUTES,
  };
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
// These are on no sidebar link, but must not open another page either.
const ALL: Permission[] = [
  ...new Set<Permission>([
    ...NAV_ITEMS.flatMap((i) => i.permissions),
    'safety.inductions.edit',
    'safety.incidents.add',
    'employees.list.edit',
  ]),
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

  it('opens nothing outside their menu for a safety user', async () => {
    const safety: Permission[] = [
      'dashboard.overview.view',
      'employees.list.view',
      'safety.inductions.view',
      'safety.inductions.edit',
      'safety.certificates.view',
      'safety.incidents.view',
      'safety.incidents.add',
    ];

    expect((await openPages(safety)).sort()).toEqual(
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

describe('one page, one permission', () => {
  it.each([
    ['safety.certificates.view', 'certificates'],
    ['safety.inductions.view', 'inductions'],
    ['employees.list.export', 'reports'],
    ['safety.compliance.export', 'reports'],
    ['manpower.zones.view', 'manpower/zones'],
    ['org-chart.chart.view', 'org-chart'],
    ['org-chart.towers.view', 'towers'],
    ['org-chart.designations.view', 'standard-structure'],
    ['org-chart.requirement.view', 'staff-requirement'],
    ['manpower.supplier-workers.view', 'manpower/supplier-workers'],
    ['manpower.timesheets.view', 'manpower/timesheets'],
    ['manpower.month.view', 'manpower/month'],
    ['admin.projects.view', 'projects'],
    ['admin.settings.view', 'admin/settings'],
    ['admin.alert-rules.view', 'admin/settings'],
    ['admin.menu.view', 'admin/settings/menu'],
  ] as [Permission, string][])('%s opens only %s', async (permission, page) => {
    const always = await openPages([]);
    expect((await openPages([permission])).filter((p) => !always.includes(p))).toEqual([page]);
  });

  it('opens Add and Edit employee separately', async () => {
    const view: Permission[] = ['employees.list.view'];
    expect(await openPages([...view, 'employees.list.add'])).toContain('employees/new');
    expect(await openPages([...view, 'employees.list.add'])).not.toContain('employees/:id/edit');
    expect(await openPages([...view, 'employees.list.edit'])).not.toContain('employees/new');
  });
});

describe('the first page', () => {
  it.each([
    [['dashboard.overview.view', 'employees.list.view', 'manpower.team.view'], '/dashboard'],
    [['employees.list.view'], '/employees'],
    [['employees.list.view', 'manpower.team.view'], '/manpower/team'],
    [['manpower.team.view', 'manpower.approvals.view'], '/manpower/team'],
    [['manpower.approvals.view'], '/manpower/approvals'],
    [['manpower.issues.view', 'attendance.daily.view'], '/manpower/problems'],
    [['manpower.report.view', 'attendance.daily.view'], '/manpower/report'],
    [['attendance.daily.view'], '/attendance/daily'],
    [['ppe.reports.view', 'ppe.stock.view'], '/ppe/expiring'],
    [['ppe.kits.view'], '/ppe/kits'],
    [['qr.tags.scan'], '/scan'],
    [['admin.roles.view', 'attendance.other-site.view'], '/admin'],
    [['admin.projects.view', 'admin.roles.view'], '/projects'],
    [['org-chart.designations.view'], '/standard-structure'],
    [['attendance.transfer-requests.view'], '/attendance/transfers'],
    [[], '/forbidden'],
  ] as [Permission[], string][])('%s starts on %s', async (permissions, url) => {
    await openPages(permissions); // sets up the signed-in user
    const start = routes.flatMap((r) => r.children ?? []).find((r) => r.path === '');
    const redirect = start?.redirectTo as unknown as () => Observable<string>;
    const result = TestBed.runInInjectionContext(() => redirect());
    expect(await firstValueFrom(result)).toBe(url);
  });
});
