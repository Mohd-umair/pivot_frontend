import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable } from 'rxjs';

import { applyServerErrors } from '../../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { EmployeesGateway } from '../employees.gateway';
import { ContactPayload, EmergencyContact } from '../employees.models';

export interface ContactDialogData {
  readonly employeeId: string;
  readonly contact?: EmergencyContact;
}

/** Same rule as the API: digits, spaces, "+", "-", "(", ")"; 6-20 characters. */
export const PHONE_PATTERN = /^\+?[0-9 ()-]{6,20}$/;

@Component({
  selector: 'app-contact-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ data.contact ? 'Edit emergency contact' : 'Add emergency contact' }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content
        ><div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Name</mat-label>
            <input matInput formControlName="contact_name" maxlength="150" required />
            @if (form.controls.contact_name.invalid) {
              <mat-error>{{
                form.controls.contact_name.getError('server') ?? 'Enter the contact’s name.'
              }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Relationship (optional)</mat-label>
            <input matInput formControlName="relationship" maxlength="50" />
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Phone</mat-label>
              <input matInput type="tel" formControlName="phone" maxlength="20" required />
              @if (form.controls.phone.invalid) {
                <mat-error>{{
                  form.controls.phone.getError('server') ?? 'Enter a valid phone number.'
                }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field>
              <mat-label>Other phone</mat-label>
              <input matInput type="tel" formControlName="alt_phone" maxlength="20" />
              @if (form.controls.alt_phone.invalid) {
                <mat-error>{{
                  form.controls.alt_phone.getError('server') ?? 'Enter a valid phone number.'
                }}</mat-error>
              }
            </mat-form-field>
          </div>
          <mat-checkbox formControlName="is_primary"
            >Primary contact (shown on the emergency card)</mat-checkbox
          >
        </div></mat-dialog-content
      >
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : 'Save' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class ContactDialog {
  protected readonly data = inject<ContactDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ContactDialog, EmergencyContact>>(MatDialogRef);
  private readonly gateway = inject(EmployeesGateway);

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    contact_name: [
      this.data.contact?.contact_name ?? '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(150)],
    ],
    relationship: [this.data.contact?.relationship ?? '', Validators.maxLength(50)],
    phone: [
      this.data.contact?.phone ?? '',
      [Validators.required, Validators.pattern(PHONE_PATTERN)],
    ],
    alt_phone: [this.data.contact?.alt_phone ?? '', Validators.pattern(PHONE_PATTERN)],
    is_primary: [this.data.contact?.is_primary ?? false],
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const payload: ContactPayload = {
      contact_name: v.contact_name.trim(),
      relationship: v.relationship.trim() || null,
      phone: v.phone.trim(),
      alt_phone: v.alt_phone.trim() || null,
      is_primary: v.is_primary,
    };
    const contact = this.data.contact;
    const request: Observable<EmergencyContact> = contact
      ? this.gateway.updateContact(this.data.employeeId, contact.id, payload)
      : this.gateway.addContact(this.data.employeeId, payload);
    this.saving.set(true);
    this.error.set(null);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        const fields = apiFieldErrors(err);
        const unmatched = applyServerErrors(this.form, fields);
        this.error.set(unmatched[0] ?? (Object.keys(fields).length ? null : apiErrorMessage(err)));
        this.saving.set(false);
      },
    });
  }
}
