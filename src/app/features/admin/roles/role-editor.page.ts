import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { filter, forkJoin, map, of, startWith } from 'rxjs';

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
import { displayDateTime } from '../../../shared/util/dates';
import { RolesGateway, UsersGateway } from '../admin.gateways';
import {
  AdminUser,
  CatalogPermission,
  DeletedRole,
  PermissionModule,
  Role,
  RoleHistoryEntry,
} from '../admin.models';
import { CloneRoleData, CloneRoleDialog } from './clone-role.dialog';
import { DeletedRoleOffer, deletedRoleFrom } from './deleted-role-offer';
import { missingNeeds, withIncluded, without } from './permission-grid';
import { GrantFilter, PermissionTable, PermissionToggle } from './permission-table';
import {
  LEVEL_LABELS,
  ModuleLevel,
  describeChanges,
  heldIn,
  isReadOnly,
  levelKeys,
  moduleHint,
  moduleLevel,
  permissionChanges,
  summarize,
} from './role-changes';
import {
  DetailChange,
  ReviewChangesData,
  ReviewChangesDialog,
  ReviewChangesResult,
} from './review-changes.dialog';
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

type Tab = 'permissions' | 'details' | 'users' | 'history';

const HISTORY_TITLES: Readonly<Record<string, string>> = {
  created: 'Role created',
  updated: 'Details changed',
  permissions_changed: 'Permissions changed',
  deleted: 'Role deleted',
  restored: 'Role restored',
};

/**
 * Create / edit a role, on four tabs: Permissions, Details, Assigned users and
 * Change history. The permission matrix comes from the server catalog
 * (config/permissions.php), so new modules appear here without code changes.
 * Nothing is saved until the changes were reviewed ("Review & save").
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
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatDividerModule,
    MatMenuModule,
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
  private readonly usersGateway = inject(UsersGateway);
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
  protected readonly original = signal<ReadonlySet<Permission>>(new Set());
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Owner of the refused name, when that role was deleted. */
  protected readonly deletedRole = signal<DeletedRole | null>(null);
  protected readonly search = signal('');
  protected readonly show = signal<GrantFilter>('all');
  protected readonly tab = signal<Tab>('permissions');
  /** Modules whose card is unfolded. */
  private readonly opened = signal<ReadonlySet<string>>(new Set());
  /** Every other role, for "Copy from a role". */
  protected readonly otherRoles = signal<readonly Role[]>([]);
  /** null = not loaded yet (each loads when its tab is first opened). */
  protected readonly users = signal<readonly AdminUser[] | null>(null);
  protected readonly history = signal<readonly RoleHistoryEntry[] | null>(null);
  protected readonly tabError = signal<string | null>(null);

  protected readonly levels: readonly ModuleLevel[] = ['none', 'view', 'custom', 'full'];
  protected readonly levelLabels = LEVEL_LABELS;
  protected readonly displayDateTime = displayDateTime;
  protected readonly moduleHint = moduleHint;

  /** Modules left after the search and the Granted / Not granted switch. */
  protected readonly visibleCatalog = computed(() => {
    const show = this.show();
    const selected = this.selected();
    return filterCatalog(this.catalog(), this.search()).filter(
      (m) =>
        show === 'all' || m.permissions.some((p) => selected.has(p.key) === (show === 'granted')),
    );
  });
  protected readonly narrowed = computed(
    () => this.search().trim() !== '' || this.show() !== 'all',
  );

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
  private readonly mine = computed(() => new Set(this.auth.user()?.permissions.company_wide ?? []));
  protected readonly totalPermissions = computed(() =>
    this.catalog().reduce((n, m) => n + m.permissions.length, 0),
  );
  protected readonly missingNeeds = computed(() => missingNeeds(this.selected(), this.catalog()));
  protected readonly granted = computed(() =>
    this.catalog().reduce((n, m) => n + heldIn(m, this.selected()), 0),
  );
  protected readonly viewOnly = computed(() => isReadOnly(this.catalog(), this.selected()));
  protected readonly summary = computed(() => summarize(this.catalog(), this.selected()));
  protected readonly usersCount = computed(() => this.role()?.users_count ?? 0);

  /* ---------- unsaved changes ---------- */

  protected readonly changes = computed(() =>
    this.isNew() ? [] : permissionChanges(this.original(), this.selected(), this.catalog()),
  );
  private readonly changesByModule = computed(() => {
    const counts = new Map<string, number>();
    for (const c of this.changes()) counts.set(c.module, (counts.get(c.module) ?? 0) + 1);
    return counts;
  });
  private readonly formValue = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue()),
    ),
    { initialValue: this.form.getRawValue() },
  );
  protected readonly detailChanges = computed<readonly DetailChange[]>(() => {
    const role = this.role();
    const v = this.formValue();
    if (!role) return [];
    const state = (on: boolean) => (on ? 'Active' : 'Inactive');
    return [
      { label: 'Name', from: role.name, to: v.name.trim() },
      { label: 'Description', from: role.description ?? '', to: v.description.trim() },
      { label: 'Colour', from: role.colour.toUpperCase(), to: v.colour.toUpperCase() },
      { label: 'Status', from: state(role.is_active), to: state(v.is_active) },
    ].filter((d) => d.from !== d.to);
  });
  protected readonly unsaved = computed(() => this.changes().length + this.detailChanges().length);
  /** "+1 added, −1 removed in Safety", then the details if they changed too. */
  protected readonly unsavedText = computed(() =>
    [describeChanges(this.changes()), this.detailChanges().length > 0 ? 'details changed' : '']
      .filter(Boolean)
      .join(', '),
  );

  constructor() {
    // The offer is about the refused name; typing another one withdraws it.
    this.form.controls.name.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.deletedRole.set(null));

    effect((onCleanup) => {
      const id = this.id();
      // Only the id reloads the page: nothing read while loading is a dependency.
      const sub = untracked(() => {
        this.loading.set(true);
        this.error.set(null);
        this.users.set(null);
        this.history.set(null);
        // A new role is named first; an existing one opens on what it may do.
        this.tab.set(id ? 'permissions' : 'details');
        return forkJoin({
          catalog: this.gateway.catalog(),
          role: id ? this.gateway.get(id) : of(null),
          roles: this.gateway.list(),
        }).subscribe({
          next: ({ catalog, role, roles }) => {
            this.catalog.set(catalog);
            this.otherRoles.set(roles.filter((r) => r.id !== id));
            this.applyRole(role);
            const first = catalog.find((m) => heldIn(m, this.selected()) > 0) ?? catalog[0];
            this.opened.set(new Set(first ? [first.module] : []));
            this.loading.set(false);
          },
          error: (err: unknown) => {
            this.error.set(apiErrorMessage(err, 'Could not load the role.'));
            this.loading.set(false);
          },
        });
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  /* ---------- permission matrix ---------- */

  /** Removing is always allowed; adding needs the permission company-wide. */
  protected canToggle(key: Permission): boolean {
    if (this.readOnly()) return false;
    return this.selected().has(key) || this.mine().has(key);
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

  protected held(m: PermissionModule): number {
    return heldIn(m, this.selected());
  }

  protected level(m: PermissionModule): ModuleLevel {
    return moduleLevel(m, this.selected());
  }

  protected changed(m: PermissionModule): number {
    return this.changesByModule().get(m.module) ?? 0;
  }

  /** Parts of the module the role holds something in, for the folded card. */
  protected featuresHeld(m: PermissionModule): number {
    return new Set(m.permissions.filter((p) => this.selected().has(p.key)).map((p) => p.feature))
      .size;
  }

  /** No access, View only or Full for one module; what you may not grant stays as it was. */
  protected setLevel(m: PermissionModule, level: ModuleLevel): void {
    if (level === 'custom') return;
    this.setLevels([m], level);
  }

  /** The same level for the whole role ("Apply preset"). */
  protected applyPreset(level: Exclude<ModuleLevel, 'custom'>): void {
    this.setLevels(this.catalog(), level);
  }

  /** Makes the boxes those of another role, as far as you may grant them. */
  protected copyFrom(role: Role): void {
    if (this.readOnly()) return;
    const theirs = withIncluded(role.permissions ?? [], this.catalog());
    const all = this.catalog().flatMap((m) => m.permissions.map((p) => p.key));
    this.replace(all, [...theirs]);
    this.toast(`Permissions copied from ${role.name}. Nothing is saved yet.`);
  }

  private setLevels(
    modules: readonly PermissionModule[],
    level: Exclude<ModuleLevel, 'custom'>,
  ): void {
    if (this.readOnly()) return;
    this.replace(
      modules.flatMap((m) => m.permissions.map((p) => p.key)),
      modules.flatMap((m) => levelKeys(m, level)),
    );
  }

  /** Within `scope`, the role ends with exactly `target` (plus what it may not lose or gain). */
  private replace(scope: readonly Permission[], target: readonly Permission[]): void {
    const keep = new Set(target);
    const kept = without(
      this.selected(),
      scope.filter((key) => !keep.has(key)),
      this.catalog(),
    );
    this.selected.set(
      withIncluded([...kept, ...target.filter((key) => this.canToggle(key))], this.catalog()),
    );
  }

  /* ---------- folding and the module list ---------- */

  protected isOpen(m: PermissionModule): boolean {
    return this.narrowed() || this.opened().has(m.module);
  }

  protected fold(m: PermissionModule): void {
    const next = new Set(this.opened());
    if (!next.delete(m.module)) next.add(m.module);
    this.opened.set(next);
  }

  /** From the list on the left: unfold the module and bring it into view. */
  protected jumpTo(m: PermissionModule): void {
    this.search.set('');
    this.show.set('all');
    this.opened.set(new Set([...this.opened(), m.module]));
    setTimeout(() =>
      document.getElementById(`module-${m.module}`)?.scrollIntoView({ behavior: 'smooth' }),
    );
  }

  /* ---------- tabs ---------- */

  protected openTab(tab: Tab): void {
    this.tab.set(tab);
    this.tabError.set(null);
    const id = this.id();
    if (!id) return;
    if (tab === 'users' && this.users() === null) {
      this.usersGateway
        .list({ role: id, per_page: 100 })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (page) => this.users.set(page.data),
          error: (err: unknown) =>
            this.tabError.set(apiErrorMessage(err, 'Could not load the users.')),
        });
    }
    if (tab === 'history' && this.history() === null) {
      this.gateway
        .history(id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (entries) => this.history.set(entries),
          error: (err: unknown) =>
            this.tabError.set(apiErrorMessage(err, 'Could not load the history.')),
        });
    }
  }

  /** Where the user holds this role: project codes, or all projects. */
  protected heldOn(user: AdminUser): string {
    const mine = user.assignments.filter((a) => a.role.id === this.id() && a.is_current);
    if (mine.some((a) => a.project === null)) return 'All projects';
    return mine.map((a) => a.project?.code).join(', ') || 'Not current';
  }

  protected historyTitle(entry: RoleHistoryEntry): string {
    return HISTORY_TITLES[entry.event ?? ''] ?? entry.event ?? 'Change';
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

  /** Existing role: show every change first; saving happens from that popup. */
  protected review(): void {
    if (this.readOnly() || this.saving() || this.unsaved() === 0) return;
    if (this.form.invalid) return this.showDetailErrors();
    this.dialog
      .open<ReviewChangesDialog, ReviewChangesData, ReviewChangesResult>(ReviewChangesDialog, {
        data: {
          roleName: this.role()?.name ?? '',
          colour: this.form.controls.colour.value,
          changes: this.changes(),
          details: this.detailChanges(),
          after: this.granted(),
          total: this.totalPermissions(),
          users: this.usersCount(),
        },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result.action === 'discard') this.reset();
        else this.save(result.reason);
      });
  }

  /** A new role has nothing to compare with, so it is created at once. */
  protected create(): void {
    if (this.readOnly() || this.saving()) return;
    if (this.form.invalid) return this.showDetailErrors();
    this.save(null);
  }

  private showDetailErrors(): void {
    this.tab.set('details');
    this.form.markAllAsTouched();
  }

  private save(reason: string | null): void {
    const v = this.form.getRawValue();
    const payload = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      colour: v.colour.toUpperCase(),
      is_active: v.is_active,
      permissions: [...this.selected()],
      ...(reason ? { reason } : {}),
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
          if (id) {
            this.applyRole({ ...this.role(), ...role });
            this.history.set(null);
            if (this.tab() === 'history') this.openTab('history');
          } else void this.router.navigate(['/admin/roles', role.id], { replaceUrl: true });
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const fields = apiFieldErrors(err);
          if (fields['name']) {
            this.form.controls.name.setErrors({ server: fields['name'] });
            this.showDetailErrors();
          }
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
