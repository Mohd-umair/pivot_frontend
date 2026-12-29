import { DecimalPipe } from '@angular/common';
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
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import {
  EMPTY_WORKER_FILTER_OPTIONS,
  NO_WORKER_FILTERS,
  WorkerFilterValue,
  WorkerFilters,
} from '../../../shared/employee/worker-filters';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { PageHeader } from '../../../shared/ui/page-header';
import { ComplianceStatus, StatusPill } from '../../../shared/ui/status-pill';
import { displayDate } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { HseGateway } from '../hse.gateway';
import { ListMeta, RegisterRow } from '../hse.models';
import { COMPLIANCE_FILTERS, StatusFilter, StatusFilterOption } from '../ui/status-filter';
import { SessionDialog, SessionDialogData } from './session.dialog';

const STATUSES = ['valid', 'due_soon', 'overdue', 'missing'] as const;

/**
 * Induction register: every active worker in scope with their last induction
 * and next refresher, latest induction first. Workers ticked here can be recorded
 * as attending one session (needs safety.inductions.add on their project).
 */
@Component({
  selector: 'app-induction-register-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTooltipModule,
    PageHeader,
    StatusFilter,
    StatusPill,
    WorkerFilters,
  ],
  templateUrl: './induction-register.page.html',
  styleUrls: ['../../admin/admin.scss', '../ui/register.scss'],
})
export class InductionRegisterPage {
  private readonly gateway = inject(HseGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly projectContext = inject(ProjectContextService);

  protected readonly date = displayDate;

  protected readonly status = signal<string | null>(
    readStatus(inject(ActivatedRoute).snapshot.queryParamMap.get('status')),
  );
  /** Employee no, name, position and project; the API filters over every page. */
  protected readonly workerFilters = signal<WorkerFilterValue>({
    ...NO_WORKER_FILTERS,
    project: this.projectContext.selectedId(),
  });
  protected readonly filterOptions = toSignal(
    this.gateway.registerFilters().pipe(catchError(() => of(EMPTY_WORKER_FILTER_OPTIONS))),
    { initialValue: EMPTY_WORKER_FILTER_OPTIONS },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(25);

  protected readonly rows = signal<readonly RegisterRow[]>([]);
  protected readonly meta = signal<ListMeta<ComplianceStatus> | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly version = signal(0);

  /** Ticked workers, kept across pages (id -> row). */
  protected readonly selected = signal<ReadonlyMap<string, RegisterRow>>(new Map());

  protected readonly subtitle = computed(() => {
    const id = this.workerFilters().project;
    const p = this.projectContext.projects().find((x) => x.id === id);
    return p ? projectLabel(p) : 'All projects you have access to';
  });

  protected readonly filters = computed<StatusFilterOption[]>(() => {
    const counts = this.meta()?.counts;
    return COMPLIANCE_FILTERS.map((f) => ({
      ...f,
      count: counts
        ? f.value === null
          ? STATUSES.reduce((sum, s) => sum + (counts[s] ?? 0), 0)
          : (counts[f.value as ComplianceStatus] ?? 0)
        : null,
    }));
  });

  /** Projects the user may record sessions on. */
  protected readonly editableProjects = computed(() =>
    this.projectContext.projects().filter((p) => this.auth.can('safety.inductions.add', p.id)),
  );
  protected readonly canRecord = computed(() => this.editableProjects().length > 0);

  protected readonly pageSelectable = computed(() => this.rows().filter((r) => this.selectable(r)));
  protected readonly allOnPageSelected = computed(() => {
    const rows = this.pageSelectable();
    return rows.length > 0 && rows.every((r) => this.selected().has(r.employee.id));
  });
  protected readonly someOnPageSelected = computed(
    () =>
      !this.allOnPageSelected() &&
      this.pageSelectable().some((r) => this.selected().has(r.employee.id)),
  );

  constructor() {
    effect((onCleanup) => {
      const query = {
        ...this.workerFilters(),
        status: this.status(),
        search: '',
        type: null,
        from: null,
        to: null,
        page: this.page() + 1,
        per_page: this.perPage(),
      };
      this.version();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.register(query).subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the induction register.'));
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

    // A new project scope or filter starts again on page 1.
    effect(() => {
      this.status();
      this.workerFilters();
      untracked(() => this.page.set(0));
    });
  }

  protected setStatus(value: string | null): void {
    this.status.set(value);
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  protected selectable(r: RegisterRow): boolean {
    return !!r.project && this.auth.can('safety.inductions.add', r.project.id);
  }

  protected toggle(r: RegisterRow): void {
    this.selected.update((current) => {
      const next = new Map(current);
      if (next.has(r.employee.id)) next.delete(r.employee.id);
      else next.set(r.employee.id, r);
      return next;
    });
  }

  protected togglePage(): void {
    const all = this.allOnPageSelected();
    this.selected.update((current) => {
      const next = new Map(current);
      for (const r of this.pageSelectable()) {
        if (all) next.delete(r.employee.id);
        else next.set(r.employee.id, r);
      }
      return next;
    });
  }

  protected clearSelection(): void {
    this.selected.set(new Map());
  }

  protected recordSession(): void {
    const rows = [...this.selected().values()];
    const projectIds = new Set(rows.map((r) => r.project?.id ?? null));
    const common = projectIds.size === 1 ? [...projectIds][0] : null;
    this.dialog
      .open<SessionDialog, SessionDialogData, number>(SessionDialog, {
        data: {
          projects: this.editableProjects(),
          projectId: common ?? this.workerFilters().project,
          employees: rows.map((r) => r.employee),
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((recorded) => {
        if (!recorded) return;
        this.snackBar.open(
          `Induction recorded for ${recorded} ${recorded === 1 ? 'worker' : 'workers'}`,
          undefined,
          { duration: 4000 },
        );
        this.clearSelection();
        this.version.update((v) => v + 1);
      });
  }
}

function readStatus(value: string | null): string | null {
  return value && (STATUSES as readonly string[]).includes(value) ? value : null;
}
