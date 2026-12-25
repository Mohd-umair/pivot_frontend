import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { EmployeesGateway } from '../employees.gateway';
import { DeleteEmployeeDialog, DeleteEmployeeDialogData } from './delete-employee.dialog';

const data: DeleteEmployeeDialogData = {
  employee: {
    id: '01J',
    full_name: 'Test Worker',
    employee_no: 'AB-10017',
    contract_type: 'LABOUR',
    position: null,
    status: 'active',
    project: null,
  },
};

async function setup(remove = vi.fn(() => of(undefined))) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
      { provide: EmployeesGateway, useValue: { remove } },
    ],
  });
  const fixture = TestBed.createComponent(DeleteEmployeeDialog);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const input = root.querySelector('input') as HTMLInputElement;
  const button = root.querySelector('button[type=submit]') as HTMLButtonElement;
  const type = async (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const submit = async () => {
    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { root, button, type, submit, remove, close };
}

describe('DeleteEmployeeDialog', () => {
  it('keeps Delete off until the right employee number is typed', async () => {
    const d = await setup();
    expect(d.button.disabled).toBe(true);
    for (const wrong of ['AB-1001', 'AB-10018', 'Test Worker', '   ']) {
      await d.type(wrong);
      expect(d.button.disabled).toBe(true);
      await d.submit(); // Enter in the box
    }
    expect(d.remove).not.toHaveBeenCalled();

    await d.type(' ab-10017 ');
    expect(d.button.disabled).toBe(false);
    await d.submit();
    expect(d.remove).toHaveBeenCalledExactlyOnceWith('01J');
    expect(d.close).toHaveBeenCalledWith(true);
  });

  it('stays open and shows the message when the API refuses', async () => {
    const d = await setup(vi.fn(() => throwError(() => new Error('x'))));
    await d.type('AB-10017');
    await d.submit();
    expect(d.close).not.toHaveBeenCalled();
    expect(d.root.querySelector('[role=alert]')?.textContent).toContain('Could not delete');
    expect(d.button.disabled).toBe(false);
  });
});
