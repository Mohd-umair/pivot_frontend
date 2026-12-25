import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';

import { AuthService } from '../../core/auth/auth.service';
import { PageHeader } from '../../shared/ui/page-header';
import { FieldError } from '../../shared/forms/field-error';
import { PasswordEye } from '../../shared/forms/password-eye';

/** Mirrors the server policy (min 12, upper, lower, number, symbol); the server is authoritative. */
function strongPassword(control: AbstractControl<string>): ValidationErrors | null {
  const v = control.value ?? '';
  const ok =
    v.length >= 12 && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && /[^A-Za-z0-9]/.test(v);
  return ok ? null : { weak: true };
}

function matchesPassword(group: AbstractControl): ValidationErrors | null {
  const pw = group.get('password')?.value as string;
  const confirm = group.get('password_confirmation')?.value as string;
  return pw && confirm && pw !== confirm ? { mismatch: true } : null;
}

@Component({
  selector: 'app-change-password-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    PageHeader,
    PasswordEye,
  ],
  template: `
    <app-page-header
      title="Change password"
      [subtitle]="
        auth.mustChangePassword()
          ? 'You must set a new password before continuing.'
          : 'Choose a strong password you do not use elsewhere.'
      "
    />
    <form [formGroup]="form" (ngSubmit)="submit()" class="card max-w-md" novalidate>
      @if (error()) {
        <p role="alert" class="m-0 mb-4 text-sm" style="color: var(--status-overdue)">
          {{ error() }}
        </p>
      }
      <mat-form-field appearance="outline" class="w-full">
        <mat-label>Current password</mat-label>
        <input
          matInput
          [type]="currentEye.shown() ? 'text' : 'password'"
          formControlName="current_password"
          autocomplete="current-password"
          required
        />
        <app-password-eye #currentEye matSuffix label="current password" />
      </mat-form-field>
      <!-- dynamic: the two-line hint/error pushes the next field down instead of overlapping it -->
      <mat-form-field appearance="outline" class="w-full" subscriptSizing="dynamic">
        <mat-label>New password</mat-label>
        <input
          matInput
          [type]="newEye.shown() ? 'text' : 'password'"
          formControlName="password"
          autocomplete="new-password"
          required
        />
        <app-password-eye #newEye matSuffix label="new password" />
        <mat-hint
          >At least 12 characters with upper and lower case, a number and a symbol.</mat-hint
        >
        <mat-error
          appFieldError
          [messages]="{
            weak: 'Too weak: at least 12 characters with upper and lower case, a number and a symbol.',
          }"
        />
      </mat-form-field>
      <mat-form-field appearance="outline" class="w-full mt-4">
        <mat-label>Confirm new password</mat-label>
        <input
          matInput
          [type]="confirmEye.shown() ? 'text' : 'password'"
          formControlName="password_confirmation"
          autocomplete="new-password"
          required
        />
        <app-password-eye #confirmEye matSuffix label="confirmed password" />
      </mat-form-field>
      @if (form.hasError('mismatch') && form.controls.password_confirmation.touched) {
        <p class="m-0 mb-3 text-sm" style="color: var(--status-overdue)">
          The passwords do not match.
        </p>
      }
      <button mat-flat-button type="submit" [disabled]="saving()">Save new password</button>
    </form>
  `,
  styles: `
    .card {
      padding: 24px;
      border-radius: 8px;
      background: var(--mat-sys-surface);
      border: 1px solid var(--mat-sys-outline-variant);
    }
  `,
})
export class ChangePasswordPage {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      current_password: ['', Validators.required],
      password: ['', [Validators.required, strongPassword]],
      password_confirmation: ['', Validators.required],
    },
    { validators: matchesPassword },
  );
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.auth.changePassword(this.form.getRawValue()).subscribe({
      next: () => void this.router.navigateByUrl('/'),
      error: (err: unknown) => {
        this.saving.set(false);
        const errors =
          err instanceof HttpErrorResponse
            ? (err.error as { errors?: Record<string, string[]> })?.errors
            : undefined;
        this.error.set(
          errors?.['current_password']?.[0] ??
            errors?.['password']?.[0] ??
            'Could not change the password. Please try again.',
        );
      },
    });
  }
}
