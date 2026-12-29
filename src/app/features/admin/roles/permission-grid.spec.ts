import { describe, expect, it } from 'vitest';

import { Permission } from '../../../core/auth/auth.models';
import { CatalogPermission, PermissionModule } from '../admin.models';
import { gridOf, missingNeeds, withIncluded, without } from './permission-grid';

const VIEW = 'qr.tags.view';
const p = (key: Permission, more: Partial<CatalogPermission> = {}): CatalogPermission => {
  const [, feature, action] = key.split('.');
  return {
    key,
    label: key,
    description: '',
    feature,
    action,
    action_label: action,
    includes: [],
    needs: [],
    company_wide_only: false,
    sensitive: false,
    when_off: null,
    ...more,
  };
};

const needs: Permission[] = ['admin.users.view'];
const qr: PermissionModule = {
  module: 'qr',
  label: 'Helmet QR',
  company_wide_only: false,
  sensitive: null,
  features: [{ key: 'tags', label: 'Helmet tags', description: '' }],
  permissions: [
    p('qr.tags.scan'),
    p('qr.tags.delete', { includes: [VIEW], needs }),
    p('qr.tags.print', { includes: [VIEW], needs }),
    p('qr.tags.add', { includes: [VIEW], needs }),
    p('qr.tags.view', { needs }),
  ],
};
const admin: PermissionModule = {
  module: 'admin',
  label: 'Administration',
  company_wide_only: false,
  sensitive: null,
  features: [{ key: 'users', label: 'Users', description: '' }],
  permissions: [p('admin.users.view', { label: 'View users' })],
};
const catalog = [admin, qr];
const set = (...keys: Permission[]) => new Set<Permission>(keys);

describe('gridOf', () => {
  it('puts features in rows and the usual actions in fixed columns', () => {
    const grid = gridOf(qr);
    expect(grid.columns.map((c) => c.label)).toEqual([
      'View',
      'Add',
      'Edit',
      'Delete',
      'Import',
      'Export',
    ]);
    expect(grid.rows[0]?.label).toBe('Helmet tags');
    expect(grid.rows[0]?.cells.map((c) => c?.key ?? null)).toEqual([
      'qr.tags.view',
      'qr.tags.add',
      null,
      'qr.tags.delete',
      null,
      null,
    ]);
  });

  it('puts every other action on its own line, so a new one needs no code here', () => {
    expect(gridOf(qr).rows[0]?.others.map((c) => c.key)).toEqual(['qr.tags.scan', 'qr.tags.print']);
  });

  it('leaves the cell empty when a feature has no such action', () => {
    const grid = gridOf({
      ...qr,
      features: [...qr.features, { key: 'log', label: 'Log', description: '' }],
      permissions: [...qr.permissions, p('qr.tags.view', { feature: 'log' })],
    });
    expect(grid.rows[1]?.cells.map((c) => c?.action ?? null)).toEqual([
      'view',
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe('ticking', () => {
  it('brings View with an action, but not with one that stands alone', () => {
    expect([...withIncluded(['qr.tags.add'], catalog)].sort()).toEqual([
      'qr.tags.add',
      'qr.tags.view',
    ]);
    expect([...withIncluded(['qr.tags.scan'], catalog)]).toEqual(['qr.tags.scan']);
  });

  it('removes what cannot work without View when View is unticked', () => {
    const left = without(
      set('admin.users.view', 'qr.tags.view', 'qr.tags.add', 'qr.tags.print', 'qr.tags.scan'),
      ['qr.tags.view'],
      catalog,
    );
    expect([...left]).toEqual(['admin.users.view', 'qr.tags.scan']);
  });

  it('keeps View when only an action is unticked', () => {
    expect([...without(set('qr.tags.view', 'qr.tags.add'), ['qr.tags.add'], catalog)]).toEqual([
      'qr.tags.view',
    ]);
  });
});

describe('missingNeeds', () => {
  it('names the permission a page also needs, once per page', () => {
    expect(missingNeeds(set('qr.tags.view', 'qr.tags.add'), catalog)).toEqual([
      { key: 'admin.users.view', label: 'View users', neededBy: ['Helmet tags'] },
    ]);
  });

  it('is empty when the role has it, or when nothing ticked needs it', () => {
    expect(missingNeeds(set('qr.tags.view', 'admin.users.view'), catalog)).toEqual([]);
    expect(missingNeeds(set('qr.tags.scan'), catalog)).toEqual([]);
  });
});
