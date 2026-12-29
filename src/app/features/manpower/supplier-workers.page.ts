import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { debounceTime, distinctUntilChanged, filter, switchMap } from 'rxjs';

import { Project } from '../../core/project/project.models';
import { Permission } from '../../core/auth/auth.models';
import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { CountCard, CountCards } from '../../shared/ui/count-cards';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { Toast } from '../../shared/ui/toast';
import { projectLabel, projectShort } from '../../shared/util/project-label';
import { ManpowerGateway } from './manpower.gateway';
import {
  EMPTY_MANPOWER_OPTIONS,
  SupplierWorker,
  SupplierWorkerImport,
  SupplierWorkerPage as Answer,
  SupplierWorkerQuery,
} from './manpower.models';
import { SupplierWorkerDialog, SupplierWorkerDialogData } from './supplier-worker.dialog';
import {
  SupplierWorkersImportData,
  SupplierWorkersImportDialog,
} from './supplier-workers-import.dialog';

/**
 * Supplier workers (/manpower/supplier-workers, manpower.supplier-workers.view):
 * add, change, delete, or upload a list. `?add=<punch number>&project=<id>` (from Daily
 * attendance) opens the form with that number filled in.
 */
@Component({
  selector: 'app-supplier-workers-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    CountCards,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header title="Supplier workers" [subtitle]="subtitle()">
      <button
        *appHasPermission="'manpower.supplier-workers.import'"
        mat-stroked-button
        type="button"
        (click)="upload()"
      >
        <mat-icon>upload_file</mat-icon>
        Upload Excel
      </button>
      <button
        *appHasPermission="'manpower.supplier-workers.add'"
        mat-flat-button
        type="button"
        (click)="edit()"
      >
        <mat-icon>add</mat-icon>
        Add worker
      </button>
    </app-page-header>

    <div class="register-filters">
      <div class="register-filters__group">
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Supplier</mat-label>
          <mat-select [value]="supplier()" (valueChange)="supplier.set($event)">
            <mat-option [value]="null">All suppliers</mat-option>
            @for (s of options().suppliers; track s.id) {
              <mat-option [value]="s.id">{{ s.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Status</mat-label>
          <mat-select [value]="status()" (valueChange)="status.set($event)">
            <mat-option [value]="null">All</mat-option>
            <mat-option value="active">Working</mat-option>
            <mat-option value="left">Left</mat-option>
          </mat-select>
        </mat-form-field>
      </div>
      <mat-form-field class="register-search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Search name, number or trade</mat-label>
        <input
          matInput
          maxlength="100"
          [value]="searchText()"
          (input)="searchText.set($any($event.target).value)"
        />
      </mat-form-field>
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <app-count-cards [cards]="cards()" />

    <section class="panel panel--flush" aria-label="Supplier workers">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading supplier workers" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">
          {{ hasFilters() ? 'No supplier worker matches.' : 'No supplier workers yet.' }}
        </p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Supplier workers
            </caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Supplier</th>
                <th scope="col">Trade</th>
                <th scope="col">Project</th>
                <th scope="col">Status</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (w of rows(); track w.id) {
                <tr>
                  <td class="wrap name">
                    {{ w.name }}
                    <div class="mono muted small">{{ w.punch_no }}</div>
                  </td>
                  <td class="wrap">{{ w.supplier.name }}</td>
                  <td class="wrap">{{ w.trade ?? '—' }}</td>
                  <td class="wrap">{{ short(w.project) }}</td>
                  <td>
                    <app-pill [tone]="w.is_active ? 'success' : 'neutral'" dot>{{
                      w.is_active ? 'Working' : 'Left'
                    }}</app-pill>
                  </td>
                  <td class="actions">
                    <button
                      *appHasPermission="'manpower.supplier-workers.edit'; project: w.project.id"
                      mat-icon-button
                      type="button"
                      (click)="edit(w)"
                      [attr.aria-label]="'Edit ' + w.name"
                    >
                      <mat-icon>edit</mat-icon>
                    </button>
                    <button
                      *appHasPermission="'manpower.supplier-workers.delete'; project: w.project.id"
                      mat-icon-button
                      type="button"
                      (click)="remove(w)"
                      [attr.aria-label]="'Delete ' + w.name"
                    >
                      <mat-icon>delete</mat-icon>
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
      @if (total() > 0) {
        <mat-paginator
          [length]="total()"
          [pageIndex]="page()"
          [pageSize]="perPage()"
          [pageSizeOptions]="[25, 50, 100]"
          (page)="onPage($event)"
          aria-label="Pages of supplier workers"
        />
      }
    </section>
  `,
  styleUrls: [
    '../admin/admin.scss',
    '../hse/ui/register.scss',
    '../attendance/attendance-table.scss',
  ],
})
export class SupplierWorkersPage {
  private readonly gateway = inject(ManpowerGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly short = projectShort;
  protected readonly options = signal(EMPTY_MANPOWER_OPTIONS);

  protected readonly supplier = signal<string | null>(null);
  protected readonly status = signal<SupplierWorkerQuery['status']>(null);
  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(50);
  private readonly version = signal(0); // +1 loads the list again

  private readonly answer = signal<Answer | null>(null);
  protected readonly rows = computed(() => this.answer()?.data ?? []);
  protected readonly total = computed(() => this.answer()?.meta.total ?? 0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly hasFilters = computed(
    () => !!(this.supplier() || this.status() || this.search()),
  );

  protected readonly cards = computed<readonly CountCard[]>(() => {
    const t = this.answer()?.totals;
    return [
      { label: 'Working', value: t?.active ?? null, icon: 'engineering' },
      { label: 'Suppliers', value: t?.suppliers ?? null, icon: 'handshake' },
      { label: 'Left', value: t?.left ?? null, icon: 'logout' },
    ];
  });
  protected readonly subtitle = computed(() => {
    const p = this.context.selected();
    return `Workers of labour suppliers, by punch number · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  private readonly query = computed<SupplierWorkerQuery>(() => ({
    project: this.context.selectedId(),
    supplier: this.supplier(),
    status: this.status(),
    search: this.search(),
  }));

  constructor() {
    this.loadOptions(true);

    // A new filter starts again at page 1.
    effect(() => {
      this.query();
      untracked(() => this.page.set(0));
    });

    effect((onCleanup) => {
      const query = this.query();
      this.version();
      const page = this.page() + 1;
      const perPage = this.perPage();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.workers(query, page, perPage).subscribe({
        next: (a) => {
          this.answer.set(a);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the supplier workers.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected edit(
    worker: SupplierWorker | null = null,
    project = this.context.selectedId(),
    punchNo = '',
  ): void {
    this.dialog
      .open<SupplierWorkerDialog, SupplierWorkerDialogData, SupplierWorker>(SupplierWorkerDialog, {
        data: {
          worker,
          options: {
            ...this.options(),
            projects: this.projectsFor(
              worker ? 'manpower.supplier-workers.edit' : 'manpower.supplier-workers.add',
            ),
          },
          project,
          punchNo,
        },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        this.toast.success(worker ? `${saved.name} saved.` : `${saved.name} added.`);
        this.reload();
      });
  }

  protected upload(): void {
    this.dialog
      .open<SupplierWorkersImportDialog, SupplierWorkersImportData, SupplierWorkerImport>(
        SupplierWorkersImportDialog,
        {
          data: {
            projects: this.projectsFor('manpower.supplier-workers.import'),
            project: this.context.selectedId(),
          },
        },
      )
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((r) => {
        this.toast.success(`${r.new} added, ${r.changed} changed.`);
        this.reload();
      });
  }

  protected remove(worker: SupplierWorker): void {
    confirmAction(this.dialog, {
      title: 'Delete this worker?',
      message: `Do this only if ${worker.name} was added by mistake: the attendance of number ${worker.punch_no} loses the name. For someone who left, edit the worker and choose Left.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.gateway.deleteWorker(worker.id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toast.success(`${worker.name} deleted.`);
          this.reload();
        },
        error: (err: unknown) =>
          this.toast.error(apiErrorMessage(err, 'Could not delete the worker.')),
      });
  }

  private projectsFor(permission: Permission): readonly Project[] {
    return this.options().projects.filter((p) => this.auth.can(permission, p.id));
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  private reload(): void {
    this.version.update((v) => v + 1);
    this.loadOptions(); // a new supplier or trade may have been typed
  }

  private loadOptions(first = false): void {
    this.gateway
      .options()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (options) => {
          this.options.set(options);
          if (first) this.addFromLink();
        },
        error: (err: unknown) =>
          this.toast.error(apiErrorMessage(err, 'Could not load the projects and suppliers.')),
      });
  }

  private addFromLink(): void {
    const query = this.route.snapshot.queryParamMap;
    const punchNo = query.get('add');
    if (!punchNo) return;
    // Out of the address, so a page refresh does not open the form again.
    void this.router.navigate([], { relativeTo: this.route, replaceUrl: true });
    if (!this.auth.can('manpower.supplier-workers.add')) return;
    this.edit(null, query.get('project') ?? this.context.selectedId(), punchNo);
  }
}
