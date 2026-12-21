import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

import { FieldError } from '../../../shared/forms/field-error';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { PpeGateway } from '../ppe.gateway';
import { PpeReason } from '../ppe.models';

/** New reason (no data) or edit one: name, Worker pays, Deduction amount, Active. */
@Component({
  selector: 'app-ppe-reason-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSlideToggleModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ reason ? 'Edit reason' : 'New reason' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content class="grid gap-1">
        @if (error()) {
          <p role="alert" class="m-0 mb-3 text-sm" style="color: var(--mat-sys-error)">
            {{ error() }}
          </p>
        }
        <mat-form-field class="w-full">
          <mat-label>Reason</mat-label>
          <input matInput formControlName="name" maxlength="100" required />
          <mat-error appFieldError="Type the reason." />
        </mat-form-field>
        <mat-slide-toggle class="mb-3" formControlName="deducts">Worker pays</mat-slide-toggle>
        @if (deducts()) {
          <mat-form-field class="w-full" subscriptSizing="dynamic">
            <mat-label>Deduction amount (AED)</mat-label>
            <input
              matInput
              type="number"
              min="0"
              max="99999.99"
              step="0.01"
              formControlName="deduction_amount"
            />
            <mat-hint>Leave empty to type the amount each time PPE is given.</mat-hint>
            <mat-error appFieldError="Enter an amount from 0 to 99,999.99, or leave it empty." />
          </mat-form-field>
        }
        <mat-slide-toggle class="mt-3" formControlName="is_active">Active</mat-slide-toggle>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Save</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class PpeReasonDialog {
  protected readonly reason = inject<PpeReason | null>(MAT_DIALOG_DATA);
  private readonly gateway = inject(PpeGateway);
  private readonly ref = inject<MatDialogRef<PpeReasonDialog, PpeReason>>(MatDialogRef);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [this.reason?.name ?? '', [Validators.required, Validators.maxLength(100)]],
    deducts: [this.reason?.deducts ?? false],
    // A number box gives a number, or null when empty.
    deduction_amount: [
      this.reason?.deduction_amount ?? (null as number | null),
      [Validators.min(0), Validators.max(99999.99)],
    ],
    is_active: [this.reason?.is_active ?? true],
  });
  protected readonly deducts = toSignal(this.form.controls.deducts.valueChanges, {
    initialValue: this.form.controls.deducts.value,
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    const v = this.form.getRawValue();
    // The amount only counts when the worker pays.
    if (this.form.invalid && !(this.form.controls.deduction_amount.invalid && !v.deducts)) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.saving()) return;
    const payload = {
      ...v,
      name: v.name.trim(),
      deduction_amount: v.deducts ? v.deduction_amount : null,
    };
    this.saving.set(true);
    this.error.set(null);
    const request = this.reason
      ? this.gateway.updateReason(this.reason.id, payload)
      : this.gateway.createReason(payload);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        let shown = false;
        for (const key of ['name', 'deduction_amount'] as const) {
          if (fields[key]) {
            this.form.controls[key].setErrors({ server: fields[key] });
            shown = true;
          }
        }
        if (!shown) this.error.set(apiErrorMessage(err, 'Could not save the reason.'));
      },
    });
  }
}
