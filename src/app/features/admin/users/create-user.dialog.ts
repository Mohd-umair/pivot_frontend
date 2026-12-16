import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { UsersGateway } from '../admin.gateways';
import { CreatedUser } from '../admin.models';

export type CreateUserResult = CreatedUser | undefined;

/** No password field: the server issues a one-time password. Roles are granted on the next screen. */
@Component({
  selector: 'app-create-user-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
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
          <mat-label>Full name</mat-label>
          <input matInput formControlName="name" autocomplete="off" maxlength="120" required />
          @if (form.controls.name.hasError('server')) {
            <mat-error>{{ form.controls.name.getError('server') }}</mat-error>
          } @else if (form.controls.name.invalid) {
            <mat-error>Enter the person's name (at least 2 characters).</mat-error>
          }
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
          @if (form.controls.email.hasError('server')) {
            <mat-error>{{ form.controls.email.getError('server') }}</mat-error>
          } @else if (form.controls.email.invalid) {
            <mat-error>Enter a valid email address.</mat-error>
          }
        </mat-form-field>
        <p class="m-0 mt-2 text-sm" style="color: var(--mat-sys-on-surface-variant)">
          A one-time password is shown after saving. You can grant roles on the next screen.
        </p>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Create user</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class CreateUserDialog {
  private readonly gateway = inject(UsersGateway);
  private readonly ref = inject<MatDialogRef<CreateUserDialog, CreateUserResult>>(MatDialogRef);

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(190)]],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid || this.saving()) {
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
        for (const key of ['name', 'email'] as const) {
          if (fields[key]) this.form.controls[key].setErrors({ server: fields[key] });
        }
        if (!fields['name'] && !fields['email'])
          this.error.set(apiErrorMessage(err, 'Could not create the user.'));
      },
    });
  }
}
