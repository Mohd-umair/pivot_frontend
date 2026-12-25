import { HttpErrorResponse } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UsersGateway } from '../admin.gateways';
import { CreateUserDialog } from './create-user.dialog';

const sara = {
  employee_no: '12345',
  full_name: 'Sara Khan',
  contract_type: 'STAFF',
  status: 'active',
  position: { title: 'HSE Officer' },
  project: null,
};

async function setup() {
  const findEmployee = vi.fn((no: string) =>
    no === '12345'
      ? of(sara)
      : throwError(
          () =>
            new HttpErrorResponse({
              status: 422,
              error: { errors: { employee_no: ['No employee has this ID.'] } },
            }),
        ),
  );
  const create = vi.fn(() => of({ user: {}, temporaryPassword: 'x' }));
  await TestBed.configureTestingModule({
    imports: [CreateUserDialog],
    providers: [
      provideZonelessChangeDetection(),
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
      { provide: UsersGateway, useValue: { findEmployee, create } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(CreateUserDialog);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const box = (name: string) =>
    root.querySelector(`input[formControlName=${name}]`) as HTMLInputElement;
  const type = (name: string, value: string) => {
    box(name).value = value;
    box(name).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const wait = () => {
    vi.advanceTimersByTime(500);
    fixture.detectChanges();
  };
  const submit = () => {
    root.querySelector('form')?.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  };
  return { root, findEmployee, create, box, type, wait, submit };
}

describe('CreateUserDialog employee ID', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fills in the name and designation, and saves them with the ID', async () => {
    const { root, findEmployee, create, box, type, wait, submit } = await setup();
    type('email', 'sara@pivot.ae');
    type('employee_no', '123');
    type('employee_no', '12345');
    submit(); // still looking: nothing is sent
    expect(create).not.toHaveBeenCalled();
    wait();
    expect(findEmployee).toHaveBeenCalledTimes(1);
    expect(box('name').value).toBe('Sara Khan');
    expect(box('designation').value).toBe('HSE Officer');
    expect(root.querySelector('app-employee-details')).not.toBeNull();

    type('designation', 'HSE Manager');
    submit();
    expect(create).toHaveBeenCalledWith({
      employee_no: '12345',
      name: 'Sara Khan',
      designation: 'HSE Manager',
      email: 'sara@pivot.ae',
    });
  });

  it('takes the filled values back and does not save when the ID is not found', async () => {
    const { root, create, box, type, wait, submit } = await setup();
    type('email', 'sara@pivot.ae');
    type('employee_no', '12345');
    wait();
    type('employee_no', '99');
    wait();
    expect(box('name').value).toBe('');
    expect(root.querySelector('mat-error')?.textContent).toContain('No employee has this ID.');
    type('name', 'Someone');
    submit();
    expect(create).not.toHaveBeenCalled();
  });

  it('saves without an employee ID', async () => {
    const { findEmployee, create, type, wait, submit } = await setup();
    type('name', 'Guest User');
    type('email', 'guest@pivot.ae');
    wait();
    submit();
    expect(findEmployee).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
  });
});
