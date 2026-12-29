import { describe, expect, it } from 'vitest';

import { Permission } from '../../../core/auth/auth.models';
import { CatalogPermission, PermissionModule } from '../admin.models';
import {
  describeChanges,
  isReadOnly,
  levelKeys,
  moduleHint,
  moduleLevel,
  permissionChanges,
  summarize,
} from './role-changes';

const p = (key: string, more: Partial<CatalogPermission> = {}): CatalogPermission => {
  const [, feature, action] = key.split('.');
  return {
    key: key as Permission,
    label: key,
    description: '',
    feature,
    action,
    action_label: action[0].toUpperCase() + action.slice(1),
    includes: [],
    needs: [],
    company_wide_only: false,
    sensitive: false,
    when_off: null,
    ...more,
  };
};
const module = (
  key: string,
  label: string,
  features: Record<string, string>,
  permissions: CatalogPermission[],
  more: Partial<PermissionModule> = {},
): PermissionModule => ({
  module: key,
  label,
  company_wide_only: false,
  sensitive: null,
  features: Object.entries(features).map(([k, l]) => ({ key: k, label: l, description: '' })),
  permissions,
  ...more,
});

const employees = module(
  'employees',
  'Employees',
  { list: 'Employee list', documents: 'ID documents' },
  [
    p('employees.list.view'),
    p('employees.list.add'),
    p('employees.documents.view'),
    p('employees.documents.reveal', {
      action_label: 'Show number and copy',
      sensitive: true,
      when_off: 'Document numbers stay masked.',
    }),
  ],
);
const medical = module(
  'medical',
  'Medical',
  { screenings: 'Screenings' },
  [p('medical.screenings.view')],
  {
    sensitive: 'sensitive health data',
  },
);
const qr = module('qr', 'Helmet QR', { tags: 'Helmet tags' }, [
  p('qr.tags.view'),
  p('qr.tags.print'),
  p('qr.tags.scan'),
]);
const admin = module('admin', 'Administration', { users: 'Users' }, [p('admin.users.view')], {
  company_wide_only: true,
});
const catalog = [employees, medical, qr, admin];
const set = (...keys: string[]) => new Set(keys as Permission[]);

describe('moduleLevel', () => {
  it('names the four levels', () => {
    expect(moduleLevel(employees, set())).toBe('none');
    expect(moduleLevel(employees, set('employees.list.view', 'employees.documents.view'))).toBe(
      'view',
    );
    expect(moduleLevel(employees, set('employees.list.view'))).toBe('custom');
    expect(moduleLevel(employees, set(...employees.permissions.map((x) => x.key)))).toBe('full');
  });

  it('gives the permissions of a level', () => {
    expect(levelKeys(employees, 'none')).toEqual([]);
    expect(levelKeys(employees, 'view')).toEqual([
      'employees.list.view',
      'employees.documents.view',
    ]);
    expect(levelKeys(employees, 'full')).toHaveLength(4);
  });
});

describe('permissionChanges', () => {
  const changes = permissionChanges(
    set('employees.list.view', 'qr.tags.view'),
    set('employees.list.view', 'employees.list.add'),
    catalog,
  );

  it('lists what was added and removed, with the names a person reads', () => {
    expect(changes.map((c) => [c.kind, c.moduleLabel, c.featureLabel, c.actionLabel])).toEqual([
      ['added', 'Employees', 'Employee list', 'Add'],
      ['removed', 'Helmet QR', 'Helmet tags', 'View'],
    ]);
  });

  it('says it in one line', () => {
    expect(describeChanges(changes)).toBe('+1 added, −1 removed in Employees and Helmet QR');
    expect(describeChanges(changes.slice(0, 1))).toBe('+1 added in Employees');
    expect(describeChanges([])).toBe('');
  });
});

describe('summarize', () => {
  it('says what a view-only role can and cannot do, and what stays masked', () => {
    const summary = summarize(catalog, set('employees.list.view', 'employees.documents.view'));

    expect(summary.can).toEqual(['Employees: view employee list and ID documents']);
    expect(summary.cannot).toEqual([
      "Can't add, edit, delete, import or export anything",
      'No access to Medical, Helmet QR or Administration',
    ]);
    expect(summary.notes).toEqual(['Document numbers stay masked. “Show number and copy” is off.']);
    expect(isReadOnly(catalog, set('employees.list.view'))).toBe(true);
  });

  it('names the other actions, and a whole module', () => {
    const summary = summarize(
      catalog,
      set(
        'employees.list.view',
        'employees.list.add',
        'qr.tags.view',
        'qr.tags.print',
        'qr.tags.scan',
      ),
    );

    expect(summary.can).toEqual([
      'Employees: view employee list; can also add',
      'Helmet QR: everything',
    ]);
    expect(summary.cannot).toEqual(['No access to Medical or Administration']);
    expect(summary.notes).toEqual([]);
  });

  it('says so when nothing is ticked', () => {
    expect(summarize(catalog, set())).toEqual({
      can: [],
      cannot: ['This role has no permissions yet'],
      notes: [],
    });
    expect(isReadOnly(catalog, set())).toBe(false);
  });
});

describe('moduleHint', () => {
  it('says why a folded module matters', () => {
    expect(moduleHint(medical)).toBe('sensitive health data');
    expect(moduleHint(admin)).toBe('applies only when granted on all projects');
    expect(moduleHint(qr)).toBe('includes Print and Scan');
    expect(moduleHint(module('m', 'M', { a: 'A', b: 'B' }, [p('m.a.view')]))).toBe('2 features');
  });
});
