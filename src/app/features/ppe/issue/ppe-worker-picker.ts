import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { catchError, of } from 'rxjs';

import { ProjectContextService } from '../../../core/project/project-context.service';
import { CONTRACT_LABELS, EmployeeStatusChip } from '../../../shared/employee/employee-status';
import {
  EMPTY_WORKER_FILTER_OPTIONS,
  NO_WORKER_FILTERS,
  WorkerFilterValue,
  WorkerFilters,
} from '../../../shared/employee/worker-filters';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { ProjectLabelPipe } from '../../../shared/util/project-label';
import { Employee } from '../../employees/employees.models';
import { PpeGateway } from '../ppe.gateway';
import { PpeWorkerPage } from '../ppe.models';
import { MAX_WORKERS } from './ppe-give-form';

/** Label of the button that ticks every worker who matches the filters, on all pages. */
export function selectAllLabel(total: number): string {
  return total <= MAX_WORKERS
    ? `Select all ${total.toLocaleString()}`
    : `Select first ${MAX_WORKERS} of ${total.toLocaleString()}`;
}

/**
 * Step 1 of Issue PPE: the workers the user may give PPE to, with filters and
 * tick boxes. The project starts as the one chosen in the top bar, or the
 * user's only project. Ticks stay when the page or a filter changes.
 */
@Component({
  selector: 'app-ppe-worker-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmployeeStatusChip,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    ProjectLabelPipe,
    WorkerFilters,
  ],
  template: `
    <app-worker-filters
      [types]="true"
      [options]="filterOptions()"
      [value]="filters()"
      (valueChange)="filters.set($event)"
    />

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <div class="selection-bar" aria-live="polite">
      <span class="count">
        @if (selected().size === 0) {
          Tick the workers who get PPE
        } @else if (selected().size === 1 && employee()) {
          <strong>{{ employee()!.full_name }}</strong> ({{ employee()!.employee_no }}) selected
        } @else {
          <strong>{{ selected().size }}</strong>
          {{ selected().size === 1 ? 'worker' : 'workers' }} selected
        }
      </span>
      @if (selected().size > 0) {
        <button mat-button type="button" (click)="selected.set(none)">Clear selection</button>
      }
      @if (total() > 0) {
        <button mat-button type="button" [disabled]="busy()" (click)="selectAll()">
          <mat-icon aria-hidden="true">done_all</mat-icon>
          {{ selectAllLabel(total()) }}
        </button>
      }
    </div>

    @if (loading() || busy()) {
      <mat-progress-bar mode="indeterminate" aria-label="Loading workers" />
    } @else {
      <div class="progress-spacer"></div>
    }

    @if (result(); as r) {
      @if (r.data.length === 0) {
        <p class="empty">No workers match these filters.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Workers you can give PPE to
            </caption>
            <thead>
              <tr>
                <th scope="col" class="check">
                  <mat-checkbox
                    [checked]="pageState() === 'all'"
                    [indeterminate]="pageState() === 'some'"
                    (change)="togglePage($event.checked)"
                    aria-label="Select all workers on this page"
                  />
                </th>
                <th scope="col">Employee no</th>
                <th scope="col">Name</th>
                <th scope="col">Employee type</th>
                <th scope="col">Position</th>
                <th scope="col">Project</th>
              </tr>
            </thead>
            <tbody>
              @for (w of r.data; track w.id) {
                <tr
                  [class.selected]="selected().has(w.id)"
                  (click)="toggle([w.id], !selected().has(w.id))"
                >
                  <td class="check" (click)="$event.stopPropagation()">
                    <mat-checkbox
                      [checked]="selected().has(w.id)"
                      (change)="toggle([w.id], $event.checked)"
                      [aria-label]="'Select ' + w.full_name"
                    />
                  </td>
                  <td class="mono">{{ w.employee_no }}</td>
                  <td>
                    {{ w.full_name }}
                    @if (w.status !== 'active') {
                      <app-employee-status [status]="w.status" />
                    }
                  </td>
                  <td>{{ types[w.contract_type] }}</td>
                  <td>{{ w.position?.title ?? '—' }}</td>
                  <td>
                    @if (w.project; as p) {
                      {{ p | projectLabel }}
                    } @else {
                      —
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
      <mat-paginator
        [length]="r.meta.total"
        [pageIndex]="page()"
        [pageSize]="perPage()"
        [pageSizeOptions]="[10, 25, 50, 100]"
        (page)="onPage($event)"
        aria-label="Worker pages"
      />
    }
  `,
  styleUrl: '../../hse/ui/register.scss',
  styles: `
    :host {
      display: block;
    }
    .selection-bar {
      flex-wrap: wrap;
      min-height: 48px;
      margin-bottom: 0;
    }
    .count {
      flex: 1 1 200px;
    }
    tbody tr {
      cursor: pointer;
    }
  `,
})
export class PpeWorkerPicker {
  private readonly ppe = inject(PpeGateway);
  private readonly projectContext = inject(ProjectContextService);

  /** Ids of the ticked workers, kept across pages and filters. */
  readonly selected = model.required<ReadonlySet<string>>();
  /** The worker, once loaded, when exactly one is ticked. */
  readonly employee = input<Employee | null>(null);

  protected readonly none: ReadonlySet<string> = new Set();
  protected readonly types = CONTRACT_LABELS;
  protected readonly selectAllLabel = selectAllLabel;

  protected readonly filters = signal<WorkerFilterValue>({
    ...NO_WORKER_FILTERS,
    project: this.projectContext.selectedId(),
  });
  protected readonly filterOptions = toSignal(
    this.ppe.workerFilters().pipe(catchError(() => of(EMPTY_WORKER_FILTER_OPTIONS))),
    { initialValue: EMPTY_WORKER_FILTER_OPTIONS },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(10);
  protected readonly result = signal<PpeWorkerPage | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly total = computed(() => this.result()?.meta.total ?? 0);
  protected readonly pageState = computed<'none' | 'some' | 'all'>(() => {
    const rows = this.result()?.data ?? [];
    const n = rows.filter((r) => this.selected().has(r.id)).length;
    return n === 0 ? 'none' : n === rows.length ? 'all' : 'some';
  });

  constructor() {
    // The top bar's project switcher sets the Project filter; so does having one project only.
    effect(() => {
      const projects = this.filterOptions().projects;
      const project =
        this.projectContext.selectedId() ?? (projects.length === 1 ? projects[0].id : null);
      untracked(() => this.filters.update((f) => (f.project === project ? f : { ...f, project })));
    });

    effect(() => {
      this.filters();
      untracked(() => this.page.set(0));
    });

    effect((onCleanup) => {
      const [filters, page, perPage] = [this.filters(), this.page(), this.perPage()];
      untracked(() => this.loading.set(true));
      const sub = this.ppe.workers(filters, page + 1, perPage).subscribe({
        next: (r) => {
          this.result.set(r);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the workers.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected toggle(ids: readonly string[], on: boolean): void {
    const next = new Set(this.selected());
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    this.selected.set(next);
  }

  protected togglePage(on: boolean): void {
    this.toggle(
      (this.result()?.data ?? []).map((r) => r.id),
      on,
    );
  }

  /** Every worker who matches the filters, on all pages (up to one save). */
  protected selectAll(): void {
    this.busy.set(true);
    this.ppe.workerIds(this.filters()).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.toggle(r.ids, true);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Could not select the workers.'));
      },
    });
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }
}
