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
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { filter, forkJoin, of } from 'rxjs';

import { Permission } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { MenuService } from '../../../core/menu/menu.service';
import { navigationInMenu } from '../../../layout/navigation';
import { sectionsInMenu } from '../admin.sections';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { AlertBanner } from '../../../shared/ui/alert-banner';
import { Breadcrumb, Crumb } from '../../../shared/ui/breadcrumb';
import { Card } from '../../../shared/ui/card';
import { EntityHeader } from '../../../shared/ui/entity-header';
import { HelpButton } from '../../../shared/ui/help/help-button';
import { Pill } from '../../../shared/ui/pill';
import { RolesGateway } from '../admin.gateways';
import { CatalogPermission, DeletedRole, PermissionModule, Role } from '../admin.models';
import { CloneRoleData, CloneRoleDialog } from './clone-role.dialog';
import { DeletedRoleOffer, deletedRoleFrom } from './deleted-role-offer';
import { missingNeeds, withIncluded, without } from './permission-grid';
import { PermissionTable, PermissionToggle } from './permission-table';
import { filterCatalog, previewRole } from './role-preview';
import { RolePreviewData, RolePreviewDialog } from './role-preview.dialog';
import { FieldError } from '../../../shared/forms/field-error';

/** Identity colours offered for roles (any #rrggbb is accepted). */
const ROLE_COLOURS = [
  '#002C50',
  '#257DE0',
  '#1E8E3E',
  '#F29900',
  '#D93025',
  '#8E44AD',
  '#00897B',
  '#80868B',
];

/**
 * Create / edit a role. The permission matrix comes from the server catalog
 * (config/permissions.php), so new modules appear here without code changes.
 *
 * Mirrors the server's anti-escalation rule: a permission you do not hold
 * company-wide cannot be ADDED (it can be kept or removed).
 */
@Component({
  selector: 'app-role-editor-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSlideToggleModule,
    AlertBanner,
    Breadcrumb,
    Card,
    DeletedRoleOffer,
    EntityHeader,
    HelpButton,
    PermissionTable,
    Pill,
  ],
  templateUrl: './role-editor.page.html',
  styleUrls: ['../admin.scss', './role-editor.page.scss'],
})
export class RoleEditorPage {
  /** Route param; undefined on /admin/roles/new. */
  readonly id = input<string>();

  private readonly gateway = inject(RolesGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly menu = inject(MenuService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly colours = ROLE_COLOURS;
  protected readonly catalog = signal<readonly PermissionModule[]>([]);
  protected readonly role = signal<Role | null>(null);
  protected readonly selected = signal<ReadonlySet<Permission>>(new Set());
  private readonly original = signal<ReadonlySet<Permission>>(new Set());
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Owner of the refused name, when that role was deleted. */
  protected readonly deletedRole = signal<DeletedRole | null>(null);
  protected readonly search = signal('');
  protected readonly visibleCatalog = computed(() => filterCatalog(this.catalog(), this.search()));

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    description: ['', Validators.maxLength(500)],
    colour: ['#257DE0', Validators.pattern(/^#[0-9A-Fa-f]{6}$/)],
    is_active: [true],
  });

  protected readonly isNew = computed(() => !this.id());
  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: 'Roles', link: '/admin/roles' },
    { label: this.isNew() ? 'New role' : (this.role()?.name ?? 'Role') },
  ]);
  protected readonly canManageUsers = computed(() => this.auth.can('admin.users.view'));
  protected readonly canAdd = computed(() => this.auth.can('admin.roles.add'));
  protected readonly isSystem = computed(() => this.role()?.is_system ?? false);
  protected readonly readOnly = computed(
    () => this.isSystem() || !(this.isNew() ? this.canAdd() : this.auth.can('admin.roles.edit')),
  );
  protected readonly canDelete = computed(
    () => !this.isNew() && !this.isSystem() && this.auth.can('admin.roles.delete'),
  );
  private readonly held = computed(() => new Set(this.auth.user()?.permissions.company_wide ?? []));
  protected readonly totalPermissions = computed(() =>
    this.catalog().reduce((n, m) => n + m.permissions.length, 0),
  );
  protected readonly missingNeeds = computed(() => missingNeeds(this.selected(), this.catalog()));
  protected readonly permissionsChanged = computed(() => {
    const a = this.selected();
    const b = this.original();
    return a.size !== b.size || [...a].some((p) => !b.has(p));
  });

  constructor() {
    // The offer is about the refused name; typing another one withdraws it.
    this.form.controls.name.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.deletedRole.set(null));

    effect((onCleanup) => {
      const id = this.id();
      this.loading.set(true);
      this.error.set(null);
      const sub = forkJoin({
        catalog: this.gateway.catalog(),
        role: id ? this.gateway.get(id) : of(null),
      }).subscribe({
        next: ({ catalog, role }) => {
          this.catalog.set(catalog);
          this.applyRole(role);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the role.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  /* ---------- permission matrix ---------- */

  /** Removing is always allowed; adding needs the permission company-wide. */
  protected canToggle(key: Permission): boolean {
    if (this.readOnly()) return false;
    return this.selected().has(key) || this.held().has(key);
  }

  protected readonly lockReason = (p: CatalogPermission): string => {
    if (this.readOnly()) return '';
    return this.canToggle(p.key)
      ? ''
      : 'You can only grant permissions you hold on all projects yourself.';
  };

  /**
   * Ticking brings what the permission includes (Add brings View); unticking
   * takes away what cannot work without it. Same reading as the server's.
   */
  protected toggle({ keys, on }: PermissionToggle): void {
    if (this.readOnly()) return;
    this.selected.set(
      on
        ? withIncluded(
            [...this.selected(), ...keys.filter((key) => this.canToggle(key))],
            this.catalog(),
          )
        : without(this.selected(), keys, this.catalog()),
    );
  }

  protected moduleState(m: PermissionModule): 'all' | 'some' | 'none' {
    const n = m.permissions.filter((p) => this.selected().has(p.key)).length;
    return n === 0 ? 'none' : n === m.permissions.length ? 'all' : 'some';
  }

  protected moduleCount(m: PermissionModule): number {
    return m.permissions.filter((p) => this.selected().has(p.key)).length;
  }

  protected toggleModule(m: PermissionModule, on: boolean): void {
    this.toggle({ keys: m.permissions.map((p) => p.key), on });
  }

  protected moduleToggleDisabled(m: PermissionModule): boolean {
    return this.readOnly() || m.permissions.every((p) => !this.canToggle(p.key));
  }

  /* ---------- actions ---------- */

  protected preview(): void {
    this.dialog.open<RolePreviewDialog, RolePreviewData>(RolePreviewDialog, {
      data: {
        roleName: this.form.controls.name.value.trim(),
        preview: previewRole(
          this.selected(),
          this.catalog(),
          navigationInMenu(this.menu.items()),
          sectionsInMenu(this.menu.items()),
        ),
      },
    });
  }

  protected save(): void {
    if (this.readOnly() || this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const payload = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      colour: v.colour.toUpperCase(),
      is_active: v.is_active,
      permissions: [...this.selected()],
    };
    const id = this.id();
    this.saving.set(true);
    this.error.set(null);
    this.deletedRole.set(null);
    (id ? this.gateway.update(id, payload) : this.gateway.create(payload))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (role) => {
          this.saving.set(false);
          this.toast(id ? 'Role saved' : `Role ${role.name} created`);
          if (id) this.applyRole({ ...role, assignments_count: this.role()?.assignments_count });
          else void this.router.navigate(['/admin/roles', role.id], { replaceUrl: true });
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const fields = apiFieldErrors(err);
          if (fields['name']) this.form.controls.name.setErrors({ server: fields['name'] });
          const deleted = deletedRoleFrom(err);
          this.deletedRole.set(deleted);
          if (!deleted) this.error.set(apiErrorMessage(err, 'Could not save the role.'));
        },
      });
  }

  /** A new role becomes the restored one; an open role keeps its unsaved changes. */
  protected onRestored(role: Role): void {
    this.toast(`Role ${role.name} restored`);
    if (this.isNew()) {
      void this.router.navigate(['/admin/roles', role.id], { replaceUrl: true });
      return;
    }
    this.deletedRole.set(null);
    this.form.controls.name.setErrors({
      server: 'A role with this name already exists. Choose a different name.',
    });
  }

  protected reset(): void {
    this.applyRole(this.role());
  }

  protected clone(): void {
    const role = this.role();
    if (!role) return;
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

  protected remove(): void {
    const role = this.role();
    if (!role) return;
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
            void this.router.navigate(['/admin/roles']);
          },
          error: (err: unknown) => this.error.set(apiErrorMessage(err)),
        }),
      );
  }

  private applyRole(role: Role | null): void {
    this.role.set(role);
    const permissions = withIncluded(role?.permissions ?? [], this.catalog());
    this.selected.set(permissions);
    this.original.set(permissions);
    this.form.reset({
      name: role?.name ?? '',
      description: role?.description ?? '',
      colour: role?.colour ?? '#257DE0',
      is_active: role?.is_active ?? true,
    });
    if (this.readOnly()) this.form.disable();
    else this.form.enable();
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Dismiss', { duration: 5000 });
  }
}
