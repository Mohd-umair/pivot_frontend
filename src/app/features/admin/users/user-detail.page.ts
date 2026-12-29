import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, filter, switchMap } from 'rxjs';
import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { AuthService } from '../../../core/auth/auth.service';
import { businessToday, displayDate } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';

import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { AlertBanner } from '../../../shared/ui/alert-banner';
import { Breadcrumb, Crumb } from '../../../shared/ui/breadcrumb';
import { Card } from '../../../shared/ui/card';
import { EntityHeader, HeaderStat } from '../../../shared/ui/entity-header';
import { HelpButton } from '../../../shared/ui/help/help-button';
import { UsersGateway } from '../admin.gateways';
import { AccessOptions, AdminUser, RoleAssignment } from '../admin.models';
import { Badge, UserStatus } from '../ui/admin-badges';
import {
  AssignmentDatesData,
  AssignmentDatesDialog,
  GrantRoleData,
  GrantRoleDialog,
} from './assignment.dialogs';
import { TemporaryPasswordData, TemporaryPasswordDialog } from './temporary-password.dialog';
import { FieldError } from '../../../shared/forms/field-error';

interface AssignmentState {
  readonly label: string;
  readonly icon: string;
  readonly tone: 'valid' | 'due' | 'missing';
}

/**
 * One user: profile, account security actions and role assignments.
 * Every action is re-checked by the API; this page only mirrors the rules
 * (e.g. self-changes disabled) so admins are not offered dead ends.
 */
@Component({
  selector: 'app-user-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    FieldError,
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatTooltipModule,
    AlertBanner,
    Badge,
    Breadcrumb,
    Card,
    EntityHeader,
    HeaderStat,
    HelpButton,
    UserStatus,
  ],
  templateUrl: './user-detail.page.html',
  styleUrls: ['../admin.scss', './user-detail.page.scss'],
})
export class UserDetailPage {
  /** Route param (component input binding). */
  readonly id = input.required<string>();

  private readonly gateway = inject(UsersGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly date = displayDate;
  protected readonly user = signal<AdminUser | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly profileError = signal<string | null>(null);
  private options: AccessOptions | null = null;

  protected readonly profile = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(190)]],
    designation: ['', [Validators.maxLength(255)]],
  });

  protected readonly canEdit = computed(() => this.auth.can('admin.users.edit'));
  protected readonly canUnlock = computed(() => this.auth.can('admin.users.unlock'));
  protected readonly canReset = computed(() => this.auth.can('admin.users.reset-password'));
  protected readonly canSetStatus = computed(() => this.auth.can('admin.users.status'));

  protected readonly isSelf = computed(() => this.user()?.is_self ?? false);

  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: 'Users', link: '/admin/users' },
    { label: this.user()?.name ?? 'User' },
  ]);
  protected readonly rolesInForce = computed(
    () => (this.user()?.assignments ?? []).filter((a) => a.is_current && a.role.is_active).length,
  );
  /** Current first, then scheduled, then expired; stable by role name. */
  protected readonly assignments = computed(() => {
    const rank = (a: RoleAssignment) => (a.is_current ? 0 : this.isScheduled(a) ? 1 : 2);
    return [...(this.user()?.assignments ?? [])].sort(
      (a, b) => rank(a) - rank(b) || a.role.name.localeCompare(b.role.name),
    );
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.id();
      this.loading.set(true);
      this.loadError.set(null);
      const sub = this.gateway.get(id).subscribe({
        next: (u) => {
          this.setUser(u);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loadError.set(apiErrorMessage(err, 'Could not load this user.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected state(a: RoleAssignment): AssignmentState {
    if (!a.role.is_active) return { label: 'Role inactive', icon: 'block', tone: 'missing' };
    if (a.is_current) return { label: 'In force', icon: 'check_circle', tone: 'valid' };
    if (this.isScheduled(a)) return { label: 'Starts later', icon: 'schedule', tone: 'due' };
    return { label: 'Ended', icon: 'history', tone: 'missing' };
  }

  protected saveProfile(): void {
    const u = this.user();
    if (!u || !this.canEdit() || this.profile.invalid || this.busy()) {
      this.profile.markAllAsTouched();
      return;
    }
    this.profileError.set(null);
    this.run(this.gateway.update(u.id, this.profile.getRawValue()), 'Profile saved', (err) => {
      const fields = apiFieldErrors(err);
      for (const key of ['name', 'email', 'designation'] as const) {
        if (fields[key]) this.profile.controls[key].setErrors({ server: fields[key] });
      }
      if (!fields['name'] && !fields['email'] && !fields['designation'])
        this.profileError.set(apiErrorMessage(err, 'Could not save.'));
    });
  }

  protected toggleActive(): void {
    const u = this.user();
    if (!u) return;
    const deactivate = u.is_active;
    confirmAction(this.dialog, {
      title: deactivate ? `Deactivate ${u.name}?` : `Reactivate ${u.name}?`,
      message: deactivate
        ? 'They are signed out at once and cannot sign in until reactivated. Their roles are kept.'
        : 'They can sign in again with their current password and roles.',
      confirmLabel: deactivate ? 'Deactivate' : 'Reactivate',
      destructive: deactivate,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.run(
          this.gateway.setActive(u.id, !deactivate),
          deactivate ? 'User deactivated' : 'User reactivated',
        ),
      );
  }

  protected unlock(): void {
    const u = this.user();
    if (u) this.run(this.gateway.unlock(u.id), 'Sign-in lock cleared');
  }

  protected resetPassword(): void {
    const u = this.user();
    if (!u) return;
    confirmAction(this.dialog, {
      title: `Reset the password of ${u.name}?`,
      message:
        'Their current password stops working and they are signed out everywhere. You will get a one-time password to give them.',
      confirmLabel: 'Reset password',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.busy.set(true);
          return this.gateway.resetPassword(u.id);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (password) => {
          this.busy.set(false);
          this.dialog.open<TemporaryPasswordDialog, TemporaryPasswordData>(
            TemporaryPasswordDialog,
            {
              disableClose: true,
              data: { title: 'Password reset', userName: u.name, email: u.email, password },
            },
          );
          this.reload();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.toast(apiErrorMessage(err, 'Could not reset the password.'));
        },
      });
  }

  protected grantRole(): void {
    const u = this.user();
    if (!u) return;
    const open = (options: AccessOptions) =>
      this.dialog
        .open<GrantRoleDialog, GrantRoleData, RoleAssignment>(GrantRoleDialog, {
          data: { userId: u.id, userName: u.name, options },
        })
        .afterClosed()
        .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
        .subscribe((a) => {
          this.toast(`${a.role.name} granted`);
          this.reload();
        });

    if (this.options) {
      open(this.options);
      return;
    }
    this.gateway.options().subscribe({
      next: (o) => {
        this.options = o;
        open(o);
      },
      error: (err: unknown) => this.toast(apiErrorMessage(err, 'Could not load roles.')),
    });
  }

  protected editDates(a: RoleAssignment): void {
    const u = this.user();
    if (!u) return;
    this.dialog
      .open<AssignmentDatesDialog, AssignmentDatesData, RoleAssignment>(AssignmentDatesDialog, {
        data: { userId: u.id, assignment: a },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast('Dates saved');
        this.reload();
      });
  }

  protected revoke(a: RoleAssignment): void {
    const u = this.user();
    if (!u) return;
    const scope = a.project ? projectLabel(a.project) : 'all projects';
    confirmAction(this.dialog, {
      title: `Remove ${a.role.name}?`,
      message: `${u.name} loses this role on ${scope} immediately. The change is recorded in the audit log.`,
      confirmLabel: 'Remove role',
      destructive: true,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.run(this.gateway.revoke(u.id, a.id), `${a.role.name} removed`, undefined, true),
      );
  }

  private isScheduled(a: RoleAssignment): boolean {
    return !!a.valid_from && a.valid_from > businessToday();
  }

  /** Runs an action, shows feedback, refreshes the user. */
  private run(
    action: Observable<unknown>,
    success: string,
    onError?: (err: unknown) => void,
    reloadAfter = false,
  ): void {
    this.busy.set(true);
    action.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busy.set(false);
        this.toast(success);
        if (reloadAfter || !isAdminUser(result)) this.reload();
        else this.setUser(result);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        if (onError) onError(err);
        else this.toast(apiErrorMessage(err));
      },
    });
  }

  private reload(): void {
    this.gateway
      .get(this.id())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (u) => this.setUser(u) });
  }

  private setUser(u: AdminUser): void {
    this.user.set(u);
    this.resetProfile(u);
  }

  protected resetProfile(u: AdminUser): void {
    this.profile.reset({ name: u.name, email: u.email, designation: u.designation ?? '' });
    if (!this.canEdit()) this.profile.disable();
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Dismiss', { duration: 5000 });
  }
}

function isAdminUser(value: unknown): value is AdminUser {
  return typeof value === 'object' && value !== null && 'assignments' in value && 'email' in value;
}
