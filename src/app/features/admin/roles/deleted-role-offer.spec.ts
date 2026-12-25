import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { RolesGateway } from '../admin.gateways';
import { CloneRoleDialog } from './clone-role.dialog';
import { deletedRoleFrom } from './deleted-role-offer';

const deleted = {
  id: '01DELETED',
  name: 'Gate Guard',
  description: null,
  permissions_count: 2,
  deleted_at: '2026-12-20T08:00:00+00:00',
};
const refusal = (extra: object = {}) =>
  new HttpErrorResponse({ status: 422, error: { errors: { name: ['Taken.'] }, ...extra } });

async function setup(err: HttpErrorResponse, restore = vi.fn(() => of({ id: '01DELETED' }))) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MAT_DIALOG_DATA, useValue: { source: { id: '01SRC', name: 'Source' } } },
      { provide: MatDialogRef, useValue: { close } },
      { provide: RolesGateway, useValue: { clone: vi.fn(() => throwError(() => err)), restore } },
    ],
  });
  const fixture = TestBed.createComponent(CloneRoleDialog);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  root.querySelector('form')?.dispatchEvent(new Event('submit'));
  await fixture.whenStable();
  const button = () =>
    [...root.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Restore deleted role'),
    );
  return { fixture, root, close, restore, button };
}

describe('deleted role offer', () => {
  it('reads the deleted role from the 422 only', () => {
    expect(deletedRoleFrom(refusal({ deleted_role: deleted }))).toEqual(deleted);
    expect(deletedRoleFrom(refusal())).toBeNull();
    expect(deletedRoleFrom(new Error('x'))).toBeNull();
  });

  it('offers to restore the deleted role that owns the name, and hands it back', async () => {
    const { root, button, restore, close } = await setup(refusal({ deleted_role: deleted }));
    expect(root.textContent).toContain(
      'Gate Guard was deleted on 20-Dec-2026. Bring it back with its 2 permissions?',
    );
    button()?.click();
    expect(restore).toHaveBeenCalledWith('01DELETED');
    expect(close).toHaveBeenCalledWith({ id: '01DELETED' });
  });

  it('withdraws the offer when another name is typed', async () => {
    const { fixture, root, button } = await setup(refusal({ deleted_role: deleted }));
    const box = root.querySelector('input') as HTMLInputElement;
    box.value = 'Another name';
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(button()).toBeUndefined();
  });

  it('offers nothing when a live role has the name', async () => {
    const { root, button } = await setup(refusal());
    expect(button()).toBeUndefined();
    expect(root.textContent).toContain('Taken.');
  });
});
