import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { EmployeeDetails, EmployeeSummary } from '../../../shared/employee/employee-details';
import { FieldError } from '../../../shared/forms/field-error';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { EmployeesGateway } from '../employees.gateway';

export interface DeleteEmployeeDialogData {
  readonly employee: EmployeeSummary & { readonly id: string };
}

/**
 * Deletes one employee, only after the user types that person's employee
 * number. Closes with true once the API has deleted the employee.
 */
@Component({
  selector: 'app-delete-employee-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmployeeDetails,
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>Delete employee?</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content
        ><div class="dialog-fields">
          <app-employee-details [employee]="employee" />
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <p class="warning">
            This employee will be removed from all lists. The record is kept, and comes back only if
            the employee is in a later employee import or ERP update. To confirm, type the employee
            number <strong>{{ employee.employee_no }}</strong> below.
          </p>
          <mat-form-field>
            <mat-label>Type the employee number</mat-label>
            <input
              matInput
              formControlName="typed"
              autocomplete="off"
              spellcheck="false"
              cdkFocusInitial
            />
            <mat-error
              appFieldError
              [messages]="{
                required: 'Type the employee number to confirm.',
                mismatch: 'This does not match the employee number above.',
              }"
            />
          </mat-form-field></div
      ></mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="deleting()">Cancel</button>
        <button
          mat-flat-button
          class="destructive"
          type="submit"
          [disabled]="typed.invalid || deleting()"
        >
          {{ deleting() ? 'Deleting…' : 'Delete employee' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .warning {
      margin: 0 0 16px;
    }
    .destructive:not(:disabled) {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
  `,
})
export class DeleteEmployeeDialog {
  protected readonly employee = inject<DeleteEmployeeDialogData>(MAT_DIALOG_DATA).employee;
  private readonly ref = inject<MatDialogRef<DeleteEmployeeDialog, boolean>>(MatDialogRef);
  private readonly gateway = inject(EmployeesGateway);

  protected readonly deleting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly typed = new FormControl('', {
    nonNullable: true,
    validators: [
      Validators.required,
      (c) => (this.matches(String(c.value)) ? null : { mismatch: true }),
    ],
  });
  protected readonly form = new FormGroup({ typed: this.typed });

  /** Spaces around the number and small/capital letters do not matter. */
  private matches(value: string): boolean {
    return value.trim().toUpperCase() === this.employee.employee_no.trim().toUpperCase();
  }

  protected submit(): void {
    if (this.typed.invalid || this.deleting()) return;
    this.deleting.set(true);
    this.error.set(null);
    this.gateway.remove(this.employee.id).subscribe({
      next: () => this.ref.close(true),
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not delete the employee.'));
        this.deleting.set(false);
      },
    });
  }
}
