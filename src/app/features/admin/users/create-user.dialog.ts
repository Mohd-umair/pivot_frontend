import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { EMPTY, catchError, distinctUntilChanged, map, switchMap, tap, timer } from 'rxjs';

import { EmployeeDetails, EmployeeSummary } from '../../../shared/employee/employee-details';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { UsersGateway } from '../admin.gateways';
import { CreatedUser } from '../admin.models';
import { FieldError } from '../../../shared/forms/field-error';

export type CreateUserResult = CreatedUser | undefined;

/** Wait until the admin stops typing the ID before looking it up. */
const LOOKUP_DELAY_MS = 400;

/**
 * Typing an employee ID fills in the name and designation, which stay editable.
 * The ID is optional: some users are not in the employee list. Employee records
 * hold no email, so that is always typed.
 * No password field: the server issues a one-time password. Roles are granted on the next screen.
 */
@Component({
  selector: 'app-create-user-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmployeeDetails,
    FieldError,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  template: `
    <h2 mat-dialog-title>Add user</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        @if (error()) {
          <p role="alert" class="m-0 mb-4 text-sm" style="color: var(--mat-sys-error)">
            {{ error() }}
          </p>
        }
        <mat-form-field class="w-full">
          <mat-label>Employee ID</mat-label>
          <!-- Enter looks the ID up; it must not send a half-filled form. -->
          <input
            matInput
            formControlName="employee_no"
            autocomplete="off"
            maxlength="30"
            (keydown.enter)="$event.preventDefault()"
          />
          <mat-hint>
            Fills in the name and designation. Leave it empty if they are not in the employee list.
          </mat-hint>
          <mat-error appFieldError />
        </mat-form-field>
        <div style="min-height: 4px" class="mb-2">
          @if (looking()) {
            <mat-progress-bar mode="indeterminate" aria-label="Finding the employee" />
          }
        </div>
        @if (employee(); as e) {
          <app-employee-details [employee]="e" />
        }
        <mat-form-field class="w-full">
          <mat-label>Full name</mat-label>
          <input matInput formControlName="name" autocomplete="off" maxlength="120" required />
          <mat-error appFieldError="Enter the person's name (at least 2 characters)." />
        </mat-form-field>
        <mat-form-field class="w-full">
          <mat-label>Designation</mat-label>
          <input matInput formControlName="designation" autocomplete="off" maxlength="255" />
          <mat-error appFieldError />
        </mat-form-field>
        <mat-form-field class="w-full">
          <mat-label>Work email</mat-label>
          <input
            matInput
            type="email"
            formControlName="email"
            autocomplete="off"
            maxlength="190"
            required
          />
          <mat-hint>They sign in with this address.</mat-hint>
          <mat-error appFieldError="Enter a valid email address." />
        </mat-form-field>
        <p class="m-0 mt-2 text-sm" style="color: var(--mat-sys-on-surface-variant)">
          A one-time password is shown after saving. You can grant roles on the next screen.
        </p>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving() || looking()">
          Create user
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class CreateUserDialog {
  private readonly gateway = inject(UsersGateway);
  private readonly ref = inject<MatDialogRef<CreateUserDialog, CreateUserResult>>(MatDialogRef);

  protected readonly form = inject(NonNullableFormBuilder).group({
    employee_no: ['', [Validators.maxLength(30)]],
    designation: ['', [Validators.maxLength(255)]],
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(190)]],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** From the first key typed until the answer, so a half-typed ID is never saved. */
  protected readonly looking = signal(false);
  protected readonly employee = signal<EmployeeSummary | null>(null);

  constructor() {
    const control = this.form.controls.employee_no;
    control.valueChanges
      .pipe(
        map((value) => value.trim()),
        distinctUntilChanged(),
        tap((no) => {
          this.clearFilled();
          this.looking.set(no !== '');
        }),
        switchMap((no) =>
          no === ''
            ? EMPTY
            : timer(LOOKUP_DELAY_MS).pipe(
                switchMap(() => this.gateway.findEmployee(no)),
                catchError((err: unknown) => {
                  this.looking.set(false);
                  control.setErrors({
                    server: apiErrorMessage(err, 'Could not look up this employee.'),
                  });
                  control.markAsTouched();
                  return EMPTY;
                }),
              ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((employee) => {
        this.looking.set(false);
        this.employee.set(employee);
        this.form.patchValue({
          name: employee.full_name,
          designation: employee.position?.title ?? '',
        });
      });
  }

  protected submit(): void {
    if (this.form.invalid || this.saving() || this.looking()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.gateway.create(this.form.getRawValue()).subscribe({
      next: (created) => this.ref.close(created),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        const keys = ['employee_no', 'name', 'designation', 'email'] as const;
        for (const key of keys) {
          if (fields[key]) this.form.controls[key].setErrors({ server: fields[key] });
        }
        if (!keys.some((key) => fields[key]))
          this.error.set(apiErrorMessage(err, 'Could not create the user.'));
      },
    });
  }

  /** The ID changed: take back what the previous employee filled in, but not what was typed. */
  private clearFilled(): void {
    const previous = this.employee();
    if (!previous) return;
    this.employee.set(null);
    const { name, designation } = this.form.controls;
    if (name.value === previous.full_name) name.reset();
    if (designation.value === (previous.position?.title ?? '')) designation.reset();
  }
}
