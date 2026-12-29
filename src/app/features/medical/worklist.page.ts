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
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { EmployeeSummary } from '../../shared/employee/employee-details';
import {
  EMPTY_WORKER_FILTER_OPTIONS,
  NO_WORKER_FILTERS,
  WorkerFilterValue,
  WorkerFilters,
  hasWorkerFilters,
} from '../../shared/employee/worker-filters';
import { apiErrorMessage } from '../../shared/http/api-error';
import { PageHeader } from '../../shared/ui/page-header';
import { displayDate } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { StatusFilter, StatusFilterOption } from '../hse/ui/status-filter';
import { MedicalGateway } from './medical.gateway';
import { PendingScreening, Screening, WorklistPage, WorklistRow } from './medical.models';
import { ScreeningDialog, ScreeningDialogData } from './profile/medical-dialogs';

const LISTS: readonly (Omit<StatusFilterOption, 'count' | 'value'> & {
  value: PendingScreening;
})[] = [
  { value: 'pre_employment', label: 'Pre-employment', icon: 'person_add', tone: 'due' },
  { value: 'post_induction', label: 'Post-induction', icon: 'school', tone: 'due' },
];

/**
 * Nurse worklist: active workers still waiting for a pre-employment or a
 * post-induction screening, on the selected project (or all of the nurse's
 * projects). Shows no medical data; recording a screening opens the dialog.
 */
@Component({
  selector: 'app-medical-worklist-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTooltipModule,
    PageHeader,
    StatusFilter,
    WorkerFilters,
  ],
  template: `
    <app-page-header title="Medical worklist" [subtitle]="subtitle()" />

    <div class="register-filters">
      <app-status-filter
        label="Pending screening"
        [options]="lists()"
        [value]="type()"
        (valueChange)="setType($event)"
      />
    </div>

    <app-worker-filters
      [options]="filterOptions()"
      [value]="workerFilters()"
      (valueChange)="workerFilters.set($event)"
    />

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section class="panel panel--flush">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading worklist" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">
          <mat-icon aria-hidden="true">task_alt</mat-icon>
          @if (filtered()) {
            No workers match these filters.
          } @else {
            Nobody is waiting for a
            {{ type() === 'pre_employment' ? 'pre-employment' : 'post-induction' }}
            screening here.
          }
        </p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Workers waiting for a screening
            </caption>
            <thead>
              <tr>
                <th scope="col">Employee no</th>
                <th scope="col">Name</th>
                <th scope="col">Project</th>
                <th scope="col">Position</th>
                <th scope="col">{{ type() === 'pre_employment' ? 'Joined' : 'Inducted' }}</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.id) {
                <tr>
                  <td class="mono">{{ r.employee_no }}</td>
                  <td>
                    <a
                      class="row-link"
                      [routerLink]="['/employees', r.id]"
                      [queryParams]="{ section: 'health' }"
                      >{{ r.full_name }}</a
                    >
                  </td>
                  <td>
                    @if (r.project; as p) {
                      <span [matTooltip]="p.name">{{ p.code }}</span>
                    } @else {
                      —
                    }
                  </td>
                  <td>{{ r.position ?? '—' }}</td>
                  <td class="nowrap">
                    {{
                      date(type() === 'pre_employment' ? r.joining_date : r.last_induction_on) ||
                        '—'
                    }}
                  </td>
                  <td class="actions">
                    @if (canRecord(r)) {
                      <button mat-stroked-button type="button" (click)="record(r)">
                        <mat-icon>medical_services</mat-icon>
                        Record
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
      @if (page(); as p) {
        <mat-paginator
          [length]="p.meta.total"
          [pageIndex]="pageIndex()"
          [pageSize]="perPage()"
          [pageSizeOptions]="[25, 50, 100]"
          (page)="onPage($event)"
          aria-label="Worklist pages"
        />
      }
    </section>
  `,
  styleUrls: ['../admin/admin.scss', '../hse/ui/register.scss'],
  styles: `
    .empty {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .empty mat-icon {
      color: var(--status-valid);
    }
  `,
})
export class MedicalWorklistPage {
  private readonly gateway = inject(MedicalGateway);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly projectContext = inject(ProjectContextService);

  protected readonly date = displayDate;
  protected readonly type = signal<PendingScreening>(
    inject(ActivatedRoute).snapshot.queryParamMap.get('type') === 'post_induction'
      ? 'post_induction'
      : 'pre_employment',
  );
  /** Employee no, name, position and project; the API filters over every page. */
  protected readonly workerFilters = signal<WorkerFilterValue>({
    ...NO_WORKER_FILTERS,
    project: this.projectContext.selectedId(),
  });
  protected readonly filterOptions = toSignal(
    this.gateway.worklistFilters().pipe(catchError(() => of(EMPTY_WORKER_FILTER_OPTIONS))),
    { initialValue: EMPTY_WORKER_FILTER_OPTIONS },
  );
  protected readonly pageIndex = signal(0);
  protected readonly perPage = signal(25);
  private readonly reloads = signal(0);

  protected readonly page = signal<WorklistPage | null>(null);
  protected readonly rows = computed<readonly WorklistRow[]>(() => this.page()?.data ?? []);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly filtered = computed(() =>
    hasWorkerFilters({ ...this.workerFilters(), project: null }),
  );

  protected readonly subtitle = computed(() => {
    const id = this.workerFilters().project;
    const p = this.projectContext.projects().find((x) => x.id === id);
    return `Workers waiting for a screening · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  protected readonly lists = computed<StatusFilterOption[]>(() => {
    const counts = this.page()?.meta.counts;
    return LISTS.map((l) => ({ ...l, count: counts ? counts[l.value] : null }));
  });

  constructor() {
    effect((onCleanup) => {
      const query = {
        type: this.type(),
        ...this.workerFilters(),
        page: this.pageIndex() + 1,
        per_page: this.perPage(),
      };
      this.reloads();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.worklist(query).subscribe({
        next: (page) => {
          this.page.set(page);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the worklist.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    // The top bar's project switcher sets the Project filter.
    effect(() => {
      const project = this.projectContext.selectedId();
      untracked(() =>
        this.workerFilters.update((f) => (f.project === project ? f : { ...f, project })),
      );
    });

    effect(() => {
      this.type();
      this.workerFilters();
      untracked(() => this.pageIndex.set(0));
    });
  }

  protected setType(value: string | null): void {
    if (value === 'pre_employment' || value === 'post_induction') this.type.set(value);
  }

  protected canRecord(row: WorklistRow): boolean {
    return this.auth.can('medical.screenings.add', row.project?.id ?? null);
  }

  protected record(row: WorklistRow): void {
    this.dialog
      .open<ScreeningDialog, ScreeningDialogData, Screening>(ScreeningDialog, {
        data: { employeeId: row.id, employee: summary(row), type: this.type() },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (!saved) return;
        this.snackBar.open(`Screening recorded for ${row.full_name}.`, undefined, {
          duration: 3000,
        });
        this.reloads.update((n) => n + 1);
      });
  }

  protected onPage(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }
}

/** The worklist holds active employees only, so its rows carry no status. */
function summary(row: WorklistRow): EmployeeSummary {
  return {
    ...row,
    position: row.position ? { title: row.position } : null,
    status: 'active',
  };
}
