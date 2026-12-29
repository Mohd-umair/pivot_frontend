import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { Permission } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { MenuService } from '../../../core/menu/menu.service';
import { RolesGateway, UsersGateway } from '../admin.gateways';
import { CatalogPermission, PermissionModule, Role } from '../admin.models';
import { ReviewChangesData, ReviewChangesResult } from './review-changes.dialog';
import { RoleEditorPage } from './role-editor.page';

const p = (key: string, more: Partial<CatalogPermission> = {}): CatalogPermission => {
  const [, feature, action] = key.split('.');
  return {
    key: key as Permission,
    label: key,
    description: '',
    feature,
    action,
    action_label: action[0].toUpperCase() + action.slice(1),
    includes:
      action === 'view' ? [] : [`${key.split('.').slice(0, 2).join('.')}.view` as Permission],
    needs: [],
    company_wide_only: false,
    sensitive: false,
    when_off: null,
    ...more,
  };
};
const catalog: PermissionModule[] = [
  {
    module: 'safety',
    label: 'Safety',
    company_wide_only: false,
    sensitive: null,
    features: [
      { key: 'inductions', label: 'Inductions', description: 'Site induction records' },
      { key: 'incidents', label: 'Incidents', description: 'Reported site incidents' },
    ],
    permissions: [
      p('safety.inductions.view'),
      p('safety.inductions.add'),
      p('safety.incidents.view'),
      p('safety.incidents.approve'),
    ],
  },
  {
    module: 'medical',
    label: 'Medical',
    company_wide_only: false,
    sensitive: 'sensitive health data',
    features: [{ key: 'screenings', label: 'Screenings', description: '' }],
    permissions: [p('medical.screenings.view')],
  },
];
const role: Role = {
  id: '01ROLE',
  name: 'Site Viewer',
  description: 'Looks only',
  colour: '#257DE0',
  is_system: false,
  is_active: true,
  permissions: ['safety.inductions.view' as Permission],
  assignments_count: 3,
  users_count: 2,
};

async function open(result?: ReviewChangesResult, mine: 'all' | string[] = 'all') {
  const all = catalog.flatMap((m) => m.permissions.map((x) => x.key));
  const update = vi.fn(() => of({ ...role, permissions: [] as Permission[] }));
  const dialogOpen = vi.fn((_: unknown, config: { data: ReviewChangesData }) => {
    void config;
    return { afterClosed: () => of(result) };
  });
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      {
        provide: AuthService,
        useValue: {
          can: () => true,
          user: () => ({ permissions: { company_wide: mine === 'all' ? all : mine } }),
        },
      },
      { provide: MenuService, useValue: { items: () => [] } },
      { provide: MatDialog, useValue: { open: dialogOpen } },
      { provide: UsersGateway, useValue: { list: vi.fn(() => of({ data: [] })) } },
      {
        provide: RolesGateway,
        useValue: {
          catalog: () => of(catalog),
          get: () => of(role),
          list: () => of([role]),
          history: vi.fn(() => of([])),
          update,
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(RoleEditorPage);
  fixture.componentRef.setInput('id', role.id);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const button = (text: string, within: ParentNode = root) =>
    [...within.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
  const box = (label: string) =>
    root.querySelector<HTMLInputElement>(`input[type=checkbox][aria-label="${label}"]`);
  return { fixture, root, button, box, update, dialogOpen };
}

describe('RoleEditorPage', () => {
  it('opens on the permissions with the module the role holds unfolded', async () => {
    const { root, box } = await open();

    expect(root.querySelector('.tab--on')?.textContent).toContain('1 / 5');
    expect(root.textContent).toContain('2 users assigned');
    expect(box('safety.inductions.view')?.checked).toBe(true);
    expect(root.querySelector('#module-medical')?.textContent).toContain(
      'No access · sensitive health data',
    );
    expect(root.querySelector('.savebar')).toBeNull();
  });

  it('marks what changed and saves only after the review, with the reason', async () => {
    const { fixture, root, button, box, update, dialogOpen } = await open({
      action: 'save',
      reason: 'Needs to record inductions',
    });

    box('safety.inductions.add')?.click();
    box('safety.incidents.approve')?.click();
    await fixture.whenStable();

    expect(root.querySelector('.savebar')?.textContent).toContain('3 unsaved changes');
    expect(root.querySelector('.savebar')?.textContent).toContain('+3 added in Safety');
    expect(root.querySelector('.row--added')?.textContent).toContain('+ Added');
    expect(update).not.toHaveBeenCalled();

    button('Review & save')?.click();
    await fixture.whenStable();

    const data = dialogOpen.mock.calls[0][1].data;
    expect(data.changes.map((c) => `${c.kind} ${c.featureLabel} ${c.actionLabel}`)).toEqual([
      'added Inductions Add',
      'added Incidents View',
      'added Incidents Approve',
    ]);
    expect(data).toMatchObject({ after: 4, total: 5, users: 2 });
    expect(update).toHaveBeenCalledWith(
      role.id,
      expect.objectContaining({
        reason: 'Needs to record inductions',
        permissions: expect.arrayContaining(['safety.inductions.add', 'safety.incidents.view']),
      }),
    );
  });

  it('throws the changes away when the review says so', async () => {
    const { fixture, root, button, box, update } = await open({ action: 'discard' });

    button('Full', root.querySelector('#module-safety') as HTMLElement)?.click();
    await fixture.whenStable();
    expect(box('safety.incidents.approve')?.checked).toBe(true);

    button('Review & save')?.click();
    await fixture.whenStable();

    expect(update).not.toHaveBeenCalled();
    expect(box('safety.incidents.approve')?.checked).toBe(false);
    expect(root.querySelector('.savebar')).toBeNull();
  });

  it('sets a module to view only, and never grants what you do not hold yourself', async () => {
    const { fixture, root, button, box } = await open(undefined, ['safety.inductions.view']);

    button('Full', root.querySelector('#module-safety') as HTMLElement)?.click();
    await fixture.whenStable();
    expect(box('safety.inductions.add')?.checked).toBe(false);

    button('No access', root.querySelector('#module-safety') as HTMLElement)?.click();
    await fixture.whenStable();
    expect(box('safety.inductions.view')?.checked).toBe(false);
    expect(root.querySelector('.savebar')?.textContent).toContain('−1 removed in Safety');
  });
});
