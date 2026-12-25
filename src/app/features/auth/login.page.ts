import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';

import { safeReturnUrl } from '../../core/auth/auth.guards';
import { AuthService } from '../../core/auth/auth.service';
import { EnvRibbon } from '../../layout/env-ribbon';
import { FieldError } from '../../shared/forms/field-error';
import { PasswordEye } from '../../shared/forms/password-eye';

@Component({
  selector: 'app-login-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    PasswordEye,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatProgressBarModule,
    EnvRibbon,
  ],
  template: `
    <app-env-ribbon />
    <div class="login">
      <section class="brand" aria-hidden="true">
        <div class="brand__inner">
          <div class="brand__badge">
            <span class="material-symbols-rounded">engineering</span>
          </div>
          <h1>Employee Induction Records</h1>
          <p>One record per worker. HR, HSE and Medical, per project.</p>
          <ul>
            <li>
              <span class="material-symbols-rounded">verified_user</span> Induction and refresher
              tracking
            </li>
            <li>
              <span class="material-symbols-rounded">qr_code_scanner</span> Helmet QR emergency card
            </li>
            <li>
              <span class="material-symbols-rounded">lock</span> Role-based access with full audit
            </li>
          </ul>
        </div>
        <div class="brand__stripe"></div>
      </section>

      <section class="form-side">
        <div class="card">
          <img
            src="brand/pivot-logo.png"
            alt="Pivot Engineering & General Contracting"
            class="h-12 mb-8"
          />
          <h2 class="m-0 text-xl font-semibold">Sign in</h2>
          <p class="m-0 mt-1 mb-6 text-sm opacity-70">Use your company account.</p>

          @if (notice()) {
            <div class="notice" role="status">
              <span class="material-symbols-rounded" aria-hidden="true">info</span>{{ notice() }}
            </div>
          }
          @if (error()) {
            <div class="error" role="alert">
              <span class="material-symbols-rounded" aria-hidden="true">error</span>{{ error() }}
            </div>
          }

          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <mat-form-field appearance="outline" class="w-full">
              <mat-label>Email</mat-label>
              <input
                matInput
                type="email"
                formControlName="email"
                autocomplete="username"
                maxlength="255"
                required
              />
              <mat-error
                appFieldError
                [messages]="{ email: 'Enter a valid email address', required: 'Email is required' }"
              />
            </mat-form-field>

            <mat-form-field appearance="outline" class="w-full">
              <mat-label>Password</mat-label>
              <input
                matInput
                [type]="eye.shown() ? 'text' : 'password'"
                formControlName="password"
                [errorStateMatcher]="passwordErrors"
                autocomplete="current-password"
                maxlength="255"
                required
              />
              <app-password-eye #eye matSuffix />
              <mat-error appFieldError="Password is required" />
            </mat-form-field>

            <button mat-flat-button type="submit" class="w-full !h-11 mt-2" [disabled]="loading()">
              Sign in
            </button>
            @if (loading()) {
              <mat-progress-bar mode="indeterminate" class="mt-3" />
            }
          </form>
          <p class="mt-6 mb-0 text-xs opacity-60">
            Forgot your password? Contact IT / your HSE administrator.
          </p>
        </div>
      </section>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }
    .login {
      flex: 1;
      display: grid;
      grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
    }
    .brand {
      position: relative;
      display: flex;
      align-items: center;
      padding: 48px;
      color: #fff;
      background: radial-gradient(circle at 20% 15%, #0d4170 0%, #002c50 55%, #001c37 100%);
      overflow: hidden;
    }
    .brand__inner {
      max-width: 440px;
      position: relative;
      z-index: 1;
    }
    .brand__badge {
      display: grid;
      place-items: center;
      width: 56px;
      height: 56px;
      border-radius: 12px;
      background: #f5a400;
      color: #002c50;
      margin-bottom: 24px;
    }
    .brand__badge span {
      font-size: 32px;
    }
    .brand h1 {
      margin: 0 0 12px;
      font: 600 32px/40px var(--app-font);
      letter-spacing: -0.01em;
    }
    .brand p {
      margin: 0 0 28px;
      opacity: 0.8;
      font-size: 16px;
    }
    .brand ul {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 14px;
    }
    .brand li {
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 15px;
      opacity: 0.92;
    }
    .brand li span {
      color: #f5a400;
    }
    .brand__stripe {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 10px;
      background: repeating-linear-gradient(-45deg, #f5a400 0 18px, #002c50 18px 36px);
    }
    .form-side {
      display: grid;
      place-items: center;
      padding: 32px;
      background: var(--mat-sys-surface);
    }
    .card {
      width: 100%;
      max-width: 400px;
    }
    .notice,
    .error {
      display: flex;
      gap: 8px;
      align-items: flex-start;
      padding: 10px 12px;
      margin-bottom: 16px;
      border-radius: 8px;
      font-size: 14px;
    }
    .notice {
      background: var(--mat-sys-secondary-container);
      color: var(--mat-sys-on-secondary-container);
    }
    .error {
      background: color-mix(in srgb, var(--status-overdue) 12%, transparent);
      color: var(--status-overdue);
    }
    @media (max-width: 899.98px) {
      .login {
        grid-template-columns: 1fr;
      }
      .brand {
        display: none;
      }
    }
  `,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly defaultErrors = inject(ErrorStateMatcher);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    password: ['', [Validators.required, Validators.maxLength(255)]],
  });
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(
    this.route.snapshot.queryParamMap.get('reason') === 'idle'
      ? 'You were signed out after a period of inactivity.'
      : null,
  );

  /** We emptied the password box after a failed sign-in: not the user's mistake. */
  private passwordCleared = false;
  /** The usual rule, but silent for a box we emptied until the user submits again. */
  protected readonly passwordErrors: ErrorStateMatcher = {
    isErrorState: (control, form) =>
      !this.passwordCleared && this.defaultErrors.isErrorState(control, form),
  };

  protected submit(): void {
    this.passwordCleared = false;
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);

    this.auth.login(this.form.getRawValue()).subscribe({
      next: (user) => {
        const target = user.must_change_password
          ? '/change-password'
          : safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
        void this.router.navigateByUrl(target);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.passwordCleared = true;
        this.form.controls.password.reset();
        this.error.set(this.describe(err));
      },
    });
  }

  private describe(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 422) {
        return (
          (err.error as { errors?: { email?: string[] } })?.errors?.email?.[0] ?? 'Sign-in failed.'
        );
      }
      if (err.status === 429) return 'Too many attempts. Please wait a minute and try again.';
      if (err.status === 0) return 'Cannot reach the server. Check your connection.';
    }
    return 'Something went wrong. Please try again.';
  }
}
