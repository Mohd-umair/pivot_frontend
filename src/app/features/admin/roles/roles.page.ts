import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';

import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { AuthService } from '../../../core/auth/auth.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { PageHeader } from '../../../shared/ui/page-header';
import { RolesGateway } from '../admin.gateways';
import { Role } from '../admin.models';
import { Badge } from '../ui/admin-badges';
import { CloneRoleData, CloneRoleDialog } from './clone-role.dialog';

@Component({
  selector: 'app-roles-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    PageHeader,
    Badge,
  ],
  template: `
    <app-page-header
      title="Roles & permissions"
      subtitle="A role is a named set of permissions. Grant roles to users on the Users tab."
    >
      <a *appHasPermission="'admin.roles.add'" mat-flat-button routerLink="/admin/roles/new">
        <mat-icon fontSet="material-symbols-rounded">add</mat-icon>
        New role
      </a>
    </app-page-header>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section class="panel panel--flush" aria-label="Roles">
      <div style="min-height: 4px">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading roles" />
        }
      </div>
      @if (!loading() && roles().length === 0 && !error()) {
        <p class="empty">No roles yet.</p>
      } @else if (roles().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Roles
            </caption>
            <thead>
              <tr>
                <th scope="col">Role</th>
                <th scope="col" class="num">Permissions</th>
                <th scope="col" class="num">Assignments</th>
                <th scope="col">Status</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (r of roles(); track r.id) {
                <tr class="clickable" (click)="open(r)">
                  <td>
                    <span class="role-name">
                      <span
                        class="role-dot"
                        [style.background]="r.colour"
                        aria-hidden="true"
                      ></span>
                      <a
                        class="row-link"
                        [routerLink]="['/admin/roles', r.id]"
                        (click)="$event.stopPropagation()"
                        >{{ r.name }}</a
                      >
                      @if (r.is_system) {
                        <app-badge label="System" icon="shield_lock" tone="due" />
                      }
                    </span>
                    @if (r.description) {
                      <div class="muted desc">{{ r.description }}</div>
                    }
                  </td>
                  <td class="num">{{ r.permissions?.length ?? 0 }}</td>
                  <td class="num">{{ r.assignments_count ?? 0 }}</td>
                  <td>
                    @if (r.is_active) {
                      <app-badge label="Active" icon="check_circle" tone="valid" />
                    } @else {
                      <app-badge label="Inactive" icon="block" tone="missing" />
                    }
                  </td>
                  <td class="actions" (click)="$event.stopPropagation()">
                    <button
                      mat-icon-button
                      type="button"
                      [matMenuTriggerFor]="menu"
                      [attr.aria-label]="'Actions for ' + r.name"
                    >
                      <mat-icon fontSet="material-symbols-rounded">more_vert</mat-icon>
                    </button>
                    <mat-menu #menu="matMenu" xPosition="before">
                      <button mat-menu-item type="button" (click)="open(r)">
                        <mat-icon fontSet="material-symbols-rounded">{{
                          canEdit(r) ? 'edit' : 'visibility'
                        }}</mat-icon>
                        {{ canEdit(r) ? 'Edit' : 'View' }}
                      </button>
                      @if (canAdd()) {
                        <button mat-menu-item type="button" (click)="clone(r)">
                          <mat-icon fontSet="material-symbols-rounded">content_copy</mat-icon>
                          Clone
                        </button>
                      }
                      @if (canEdit(r)) {
                        <button mat-menu-item type="button" (click)="toggleActive(r)">
                          <mat-icon fontSet="material-symbols-rounded">{{
                            r.is_active ? 'block' : 'check_circle'
                          }}</mat-icon>
                          {{ r.is_active ? 'Deactivate' : 'Activate' }}
                        </button>
                      }
                      @if (canDelete(r)) {
                        <button mat-menu-item type="button" (click)="remove(r)">
                          <mat-icon fontSet="material-symbols-rounded">delete</mat-icon>
                          Delete
                        </button>
                      }
                    </mat-menu>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
  styleUrl: '../admin.scss',
  styles: `
    .role-name {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .role-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      flex: none;
    }
    .desc {
      margin: 2px 0 0 18px;
      max-width: 60ch;
    }
  `,
})
export class RolesPage {
  private readonly gateway = inject(RolesGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** In the order of the API: newest first. */
  protected readonly roles = signal<readonly Role[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly canAdd = computed(() => this.auth.can('admin.roles.add'));

  constructor() {
    this.load();
  }

  protected canEdit(role: Role): boolean {
    return !role.is_system && this.auth.can('admin.roles.edit');
  }

  protected canDelete(role: Role): boolean {
    return !role.is_system && this.auth.can('admin.roles.delete');
  }

  protected open(role: Role): void {
    void this.router.navigate(['/admin/roles', role.id]);
  }

  protected clone(role: Role): void {
    this.dialog
      .open<CloneRoleDialog, CloneRoleData, Role>(CloneRoleDialog, {
        data: { source: role },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((created) => {
        this.toast(`${created.name} is ready`);
        void this.router.navigate(['/admin/roles', created.id]);
      });
  }

  protected toggleActive(role: Role): void {
    const deactivate = role.is_active;
    confirmAction(this.dialog, {
      title: deactivate ? `Deactivate ${role.name}?` : `Activate ${role.name}?`,
      message: deactivate
        ? `Everyone holding this role loses its permissions at once (${role.assignments_count ?? 0} assignments). The assignments are kept and work again if you reactivate it.`
        : 'Everyone assigned this role gets its permissions back at once.',
      confirmLabel: deactivate ? 'Deactivate' : 'Activate',
      destructive: deactivate,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.gateway.update(role.id, { is_active: !deactivate }).subscribe({
          next: () => {
            this.toast(deactivate ? 'Role deactivated' : 'Role activated');
            this.load();
          },
          error: (err: unknown) => this.toast(apiErrorMessage(err)),
        }),
      );
  }

  protected remove(role: Role): void {
    confirmAction(this.dialog, {
      title: `Delete ${role.name}?`,
      message:
        'Roles that are still assigned cannot be deleted; deactivate them instead. To bring a deleted role back later, create a new role with the same name.',
      confirmLabel: 'Delete role',
      destructive: true,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.gateway.remove(role.id).subscribe({
          next: () => {
            this.toast('Role deleted');
            this.load();
          },
          error: (err: unknown) => this.toast(apiErrorMessage(err)),
        }),
      );
  }

  private load(): void {
    this.loading.set(true);
    this.gateway
      .list()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (roles) => {
          this.roles.set(roles);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load roles.'));
          this.loading.set(false);
        },
      });
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Dismiss', { duration: 6000 });
  }
}
