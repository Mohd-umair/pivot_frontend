import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { addMonthsNoOverflow, businessToday } from '../../../shared/util/dates';
import { UsersGateway } from '../admin.gateways';
import { GrantRoleDialog } from './assignment.dialogs';

const today = businessToday();
const nextYear = addMonthsNoOverflow(today, 12);
const later = addMonthsNoOverflow(today, 13);
const lastMonth = addMonthsNoOverflow(today, -1);

async function setup() {
  const grant = vi.fn(() => of({}));
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: { userId: '01U', userName: 'Sara', options: { roles: [], projects: [] } },
      },
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
      { provide: UsersGateway, useValue: { grant } },
    ],
  });
  const fixture = TestBed.createComponent(GrantRoleDialog);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const dialog = fixture.componentInstance as unknown as {
    form: { patchValue(v: object): void };
    submit(): void;
  };
  dialog.form.patchValue({ role: '01R', scope: 'all' });
  const [starts, ends] = Array.from(root.querySelectorAll<HTMLInputElement>('input[type=date]'));
  const type = async (box: HTMLInputElement, value: string) => {
    box.value = value;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const save = async () => {
    dialog.submit();
    await fixture.whenStable();
    return root.querySelector('mat-error')?.textContent ?? null;
  };
  return { grant, starts, ends, type, save };
}

describe('GrantRoleDialog dates', () => {
  it('sends the end date', async () => {
    const { grant, starts, ends, type, save } = await setup();
    await type(starts, today);
    await type(ends, nextYear);
    expect(await save()).toBeNull();
    expect(grant).toHaveBeenCalledWith('01U', {
      role: '01R',
      project: null,
      valid_from: today,
      valid_to: nextYear,
    });
  });

  it('does not save an end date in the past, even when the start is earlier', async () => {
    const { grant, starts, ends, type, save } = await setup();
    await type(starts, addMonthsNoOverflow(today, -6));
    await type(ends, lastMonth);
    expect(await save()).toContain('or later.');
    expect(grant).not.toHaveBeenCalled();
  });

  it('does not save an end date before the start, whichever was typed last', async () => {
    const { grant, starts, ends, type, save } = await setup();
    await type(ends, nextYear);
    await type(starts, later);
    expect(await save()).toContain('or later.');
    expect(grant).not.toHaveBeenCalled();
  });
});
