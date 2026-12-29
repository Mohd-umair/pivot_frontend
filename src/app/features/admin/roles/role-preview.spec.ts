import { describe, expect, it } from 'vitest';

import { Permission } from '../../../core/auth/auth.models';
import { NavSection } from '../../../layout/navigation';
import { AdminSection } from '../admin.sections';
import { CatalogPermission, PermissionModule } from '../admin.models';
import { filterCatalog, previewRole } from './role-preview';

const p = (
  key: Permission,
  label: string,
  description: string,
  more: Partial<CatalogPermission> = {},
): CatalogPermission => ({
  key,
  label,
  description,
  feature: null,
  action: null,
  action_label: null,
  includes: [],
  needs: [],
  company_wide_only: false,
  ...more,
});

const catalog: PermissionModule[] = [
  {
    module: 'employees',
    label: 'Employees',
    company_wide_only: false,
    features: [],
    permissions: [
      p('employees.view', 'View employees', 'See records'),
      p('hse.edit', 'Edit HSE', 'Inductions and helmet tags'),
    ],
  },
  {
    module: 'admin',
    label: 'Administration',
    company_wide_only: true,
    features: [],
    permissions: [p('users.manage', 'Manage users', 'Create users')],
  },
];

const nav: NavSection[] = [
  { items: [{ label: 'Help', icon: 'help', route: '/help', permissions: [] }] },
  {
    title: 'Records',
    items: [
      { label: 'Employees', icon: 'badge', route: '/employees', permissions: ['employees.view'] },
      { label: 'Incidents', icon: 'report', route: '/incidents', permissions: ['hse.edit'] },
    ],
  },
];

const tabs: AdminSection[] = [
  { path: 'users', label: 'Users', permission: 'users.manage' },
  { path: 'roles', label: 'Roles', permission: 'roles.manage' },
];

const set = (...p: Permission[]) => new Set<Permission>(p);

describe('previewRole', () => {
  it('shows only menu items the permissions unlock, plus open items', () => {
    const p = previewRole(set('employees.view'), catalog, nav, tabs);
    expect(p.menu.map((s) => s.items.map((i) => i.label))).toEqual([['Help'], ['Employees']]);
    expect(p.adminTabs).toEqual([]);
    expect(p.capabilities).toEqual([{ module: 'Employees', labels: ['View employees'] }]);
    expect(p.companyWideOnly).toEqual([]);
  });

  it('lists admin tabs and flags company-wide-only modules', () => {
    const p = previewRole(set('users.manage'), catalog, nav, tabs);
    expect(p.adminTabs).toEqual(['Users']);
    expect(p.companyWideOnly).toEqual(['Administration']);
  });

  it('flags a single all-projects permission inside another module', () => {
    const mixed: PermissionModule[] = [
      {
        module: 'employees',
        label: 'Employees',
        company_wide_only: false,
        features: [],
        permissions: [
          p('employees.view', 'View employees', ''),
          p('import.run', 'Run import', '', { company_wide_only: true }),
        ],
      },
    ];
    const both = previewRole(set('employees.view', 'import.run'), mixed, nav, tabs);
    expect(both.companyWideOnly).toEqual(['Run import']);
  });
});

describe('filterCatalog', () => {
  it('keeps the whole feature when one of its actions matches', () => {
    const tag = (key: Permission, action: string) =>
      p(key, action, '', { feature: 'tags', action, action_label: action });
    const qr: PermissionModule = {
      module: 'qr',
      label: 'QR',
      company_wide_only: false,
      features: [{ key: 'tags', label: 'Tags' }],
      permissions: [tag('qr.tags.view', 'view'), tag('qr.tags.print', 'print')],
    };
    expect(filterCatalog([qr], 'print')[0]?.permissions).toHaveLength(2);
  });

  it('keeps everything for an empty query', () => {
    expect(filterCatalog(catalog, '  ')).toBe(catalog);
  });

  it('matches label, description or key, case-insensitively', () => {
    expect(filterCatalog(catalog, 'HELMET')[0]?.permissions.map((p) => p.key)).toEqual([
      'hse.edit',
    ]);
    expect(filterCatalog(catalog, 'users.man').map((m) => m.module)).toEqual(['admin']);
  });

  it('keeps a whole module when its name matches', () => {
    expect(filterCatalog(catalog, 'employ')[0]?.permissions).toHaveLength(2);
  });

  it('drops modules with no match', () => {
    expect(filterCatalog(catalog, 'zzz')).toEqual([]);
  });
});
