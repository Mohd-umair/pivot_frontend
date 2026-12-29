import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of } from 'rxjs';

import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { CountCard, CountCards } from '../../../shared/ui/count-cards';
import { PageHeader } from '../../../shared/ui/page-header';
import { UsersGateway } from '../admin.gateways';
import { AdminUser, Page, UserStatusFilter } from '../admin.models';
import { RoleChip, UserStatus } from '../ui/admin-badges';
import { CreateUserDialog, CreateUserResult } from './create-user.dialog';
import { TemporaryPasswordData, TemporaryPasswordDialog } from './temporary-password.dialog';
import { ProjectLabelPipe } from '../../../shared/util/project-label';

const MAX_CHIPS = 3;

/**
 * User list: server-side search, filters and paging (the API is the only
 * source of truth and keeps results inside the admin's company).
 */
@Component({
  selector: 'app-users-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    ProjectLabelPipe,
    FormsModule,
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    SelectSearch,
    CountCards,
    PageHeader,
    RoleChip,
    UserStatus,
  ],
  templateUrl: './users.page.html',
  styleUrl: '../admin.scss',
})
export class UsersPage {
  private readonly gateway = inject(UsersGateway);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly maxChips = MAX_CHIPS;

  // Filters
  protected readonly search = signal('');
  protected readonly status = signal<UserStatusFilter | null>(null);
  /** Pre-filled from ?role=<id> (linked from the role editor). */
  protected readonly role = signal<string | null>(
    inject(ActivatedRoute).snapshot.queryParamMap.get('role'),
  );
  protected readonly project = signal<string | null>(null);
  protected readonly pageIndex = signal(0);
  protected readonly pageSize = signal(25);

  private readonly debouncedSearch = toSignal(
    toObservable(this.search).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );

  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of({ roles: [], projects: [] }))),
    { initialValue: { roles: [], projects: [] } },
  );

  protected readonly result = signal<Page<AdminUser> | null>(null);
  protected readonly cards = computed<CountCard[]>(() => [
    { label: 'Users', value: this.result()?.meta.total ?? null, icon: 'group' },
  ]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly hasFilters = computed(
    () => !!(this.search() || this.status() || this.role() || this.project()),
  );

  constructor() {
    // Any filter change goes back to the first page.
    effect(() => {
      this.debouncedSearch();
      this.status();
      this.role();
      this.project();
      this.pageIndex.set(0);
    });

    effect((onCleanup) => {
      const query = {
        search: this.debouncedSearch().trim(),
        status: this.status(),
        role: this.role(),
        project: this.project(),
        page: this.pageIndex() + 1,
        per_page: this.pageSize(),
      };
      this.loading.set(true);
      this.error.set(null);
      const sub = this.gateway.list(query).subscribe({
        next: (page) => {
          this.result.set(page);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load users.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected onPage(e: PageEvent): void {
    this.pageSize.set(e.pageSize);
    this.pageIndex.set(e.pageIndex);
  }

  protected clearFilters(): void {
    this.search.set('');
    this.status.set(null);
    this.role.set(null);
    this.project.set(null);
  }

  protected open(user: AdminUser): void {
    void this.router.navigate(['/admin/users', user.id]);
  }

  protected addUser(): void {
    this.dialog
      .open<CreateUserDialog, undefined, CreateUserResult>(CreateUserDialog)
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((created) => {
        if (!created) return;
        this.dialog
          .open<TemporaryPasswordDialog, TemporaryPasswordData>(TemporaryPasswordDialog, {
            disableClose: true,
            data: {
              title: 'User created',
              userName: created.user.name,
              email: created.user.email,
              password: created.temporaryPassword,
            },
          })
          .afterClosed()
          .subscribe(() => void this.router.navigate(['/admin/users', created.user.id]));
      });
  }
}
