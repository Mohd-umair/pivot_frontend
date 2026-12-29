import { DecimalPipe } from '@angular/common';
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
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, Subscription, debounceTime, filter, timer } from 'rxjs';

import { HasPermissionDirective } from '../../../core/auth/has-permission.directive';
import { saveBlob } from '../../../shared/files/file-viewer';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill, Tone } from '../../../shared/ui/pill';
import { displayDateTime } from '../../../shared/util/dates';
import { ErpSyncGateway } from './erp-sync.gateway';
import { ErpSyncError, ErpSyncMeta, ErpSyncRun, ErpSyncStatus } from './erp-sync.models';

/** How often the list refreshes while a sync is queued or running. */
const POLL_MS = 3000;

const STATUS: Record<ErpSyncStatus, { label: string; tone: Tone }> = {
  queued: { label: 'Waiting', tone: 'neutral' },
  running: { label: 'Running', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
};

const TRIGGER: Record<ErpSyncRun['trigger'], string> = {
  schedule: 'Automatic',
  manual: 'Sync now',
  console: 'Server command',
};

/**
 * Admin > ERP sync (admin.erp.view): every sync of employees from the company ERP,
 * what it changed, and the employees it could not save. "Sync now" queues a
 * run; the list refreshes by itself until it finishes.
 */
@Component({
  selector: 'app-erp-sync-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    DecimalPipe,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTooltipModule,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header
      title="ERP sync"
      subtitle="Employees come from the company ERP. New workers are added, changes and transfers are copied, leavers are marked as left."
    >
      <button
        *appHasPermission="'admin.erp.sync'"
        mat-stroked-button
        type="button"
        [disabled]="busy()"
        (click)="start(true)"
      >
        <mat-icon aria-hidden="true">science</mat-icon> Try without saving
      </button>
      <button
        *appHasPermission="'admin.erp.sync'"
        mat-flat-button
        type="button"
        [disabled]="busy()"
        (click)="start(false)"
      >
        <mat-icon aria-hidden="true">sync</mat-icon> Sync now
      </button>
    </app-page-header>

    <p class="schedule" aria-live="polite">
      <mat-icon aria-hidden="true">{{ meta()?.scheduled ? 'schedule' : 'schedule_send' }}</mat-icon>
      @if (meta()?.scheduled) {
        Runs by itself every {{ meta()?.every_minutes }} minutes.
      } @else {
        Automatic sync is off on this server.
      }
      @if (meta()?.last_success_at; as at) {
        Last successful sync: {{ when(at) }}.
      }
    </p>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section class="panel panel--flush" aria-label="Syncs">
      <div style="min-height: 4px">
        @if (loading() || running()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading the syncs" />
        }
      </div>

      @if (!loading() && runs().length === 0) {
        <p class="empty">No sync yet. Click Sync now to bring in the employees.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Syncs
            </caption>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Started by</th>
                <th scope="col">Status</th>
                <th scope="col" class="num">Added</th>
                <th scope="col" class="num">Updated</th>
                <th scope="col" class="num">Transferred</th>
                <th scope="col" class="num">Left</th>
                <th scope="col" class="num">No change</th>
                <th scope="col">Problems</th>
              </tr>
            </thead>
            <tbody>
              @for (r of runs(); track r.id) {
                <tr [class.selected]="selected()?.id === r.id">
                  <td class="nowrap">{{ when(r.started_at ?? r.created_at) }}</td>
                  <td>
                    <div>{{ r.started_by ?? trigger(r) }}</div>
                    @if (r.started_by) {
                      <div class="muted">{{ trigger(r) }}</div>
                    }
                  </td>
                  <td>
                    <app-pill [tone]="status(r).tone" dot>{{ status(r).label }}</app-pill>
                    @if (r.dry_run) {
                      <app-pill
                        tone="warning"
                        matTooltip="Tried without saving: nothing in the app changed."
                        >Trial</app-pill
                      >
                    }
                    @if (r.message) {
                      <div class="message">{{ r.message }}</div>
                    }
                  </td>
                  <td class="num">{{ count(r, 'created') }}</td>
                  <td class="num">{{ count(r, 'updated') }}</td>
                  <td class="num">{{ count(r, 'transferred') }}</td>
                  <td class="num">{{ count(r, 'left') }}</td>
                  <td class="num">{{ count(r, 'unchanged') }}</td>
                  <td>
                    @if (r.errors_count) {
                      <button mat-button type="button" (click)="open(r)">
                        Problems ({{ r.errors_count | number }})
                      </button>
                    } @else if (r.status === 'completed') {
                      <span class="muted">None</span>
                    } @else {
                      <span class="muted">—</span>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <mat-paginator
          [length]="total()"
          [pageIndex]="page()"
          [pageSize]="perPage"
          [hidePageSize]="true"
          (page)="onRunsPage($event)"
          aria-label="Sync pages"
        />
      }
    </section>

    @if (selected(); as run) {
      <section class="panel problems" aria-label="Problems of the selected sync">
        <div class="problems__head">
          <h2>Problems of the sync on {{ when(run.started_at ?? run.created_at) }}</h2>
          <button mat-icon-button type="button" aria-label="Close problems" (click)="close()">
            <mat-icon>close</mat-icon>
          </button>
        </div>
        <p class="muted hint">Fix these in the ERP. Every next sync tries these employees again.</p>
        <div class="problems__tools">
          <mat-form-field class="register-search" subscriptSizing="dynamic">
            <mat-icon matPrefix aria-hidden="true">search</mat-icon>
            <mat-label>Search</mat-label>
            <input
              matInput
              maxlength="100"
              placeholder="Employee number or word"
              [value]="search()"
              (input)="searchChanged($any($event.target).value)"
            />
          </mat-form-field>
          <button
            *appHasPermission="'admin.erp.export'"
            mat-stroked-button
            type="button"
            [disabled]="exporting() || problemsTotal() === 0"
            (click)="exportProblems(run)"
          >
            <mat-icon>download</mat-icon>
            {{ exporting() ? 'Preparing…' : 'Export to Excel' }}
          </button>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Problems
            </caption>
            <thead>
              <tr>
                <th scope="col">Employee no</th>
                <th scope="col">Field</th>
                <th scope="col">Problem</th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              @for (e of problems(); track $index) {
                <tr>
                  <td class="mono">{{ e.employee_no ?? '—' }}</td>
                  <td>{{ e.field ?? '—' }}</td>
                  <td>{{ e.message }}</td>
                  <td>
                    @if (e.row_skipped) {
                      <app-pill tone="danger">Not saved</app-pill>
                    } @else {
                      <app-pill tone="warning">Saved without this value</app-pill>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="4" class="muted">No problem matches.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <mat-paginator
          [length]="problemsTotal()"
          [pageIndex]="problemsPage()"
          [pageSize]="problemsPerPage()"
          [pageSizeOptions]="[25, 50, 100]"
          (page)="onProblemsPage($event)"
          aria-label="Problem pages"
        />
      </section>
    }
  `,
  styles: `
    .schedule {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin: -8px 0 16px;
      font-size: 14px;
      color: var(--mat-sys-on-surface-variant);
    }
    .schedule mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .message {
      margin-top: 4px;
      max-width: 40ch;
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    tr.selected td {
      background: color-mix(in srgb, var(--mat-sys-primary) 6%, transparent);
    }
    .problems {
      margin-top: 24px;
    }
    .problems__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .problems__head h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
    .problems__tools {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .hint {
      margin: 4px 0 12px;
      font-size: 13px;
    }
    app-pill + app-pill {
      margin-left: 6px;
    }
  `,
})
export class ErpSyncPage {
  private readonly gateway = inject(ErpSyncGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly perPage = 20;
  protected readonly runs = signal<readonly ErpSyncRun[]>([]);
  protected readonly meta = signal<ErpSyncMeta | null>(null);
  protected readonly total = signal(0);
  protected readonly page = signal(0);
  protected readonly loading = signal(true);
  protected readonly starting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly selected = signal<ErpSyncRun | null>(null);
  protected readonly problems = signal<readonly ErpSyncError[]>([]);
  protected readonly problemsTotal = signal(0);
  protected readonly problemsPage = signal(0);
  protected readonly problemsPerPage = signal(50);
  protected readonly search = signal('');
  protected readonly exporting = signal(false);

  /** A sync is waiting or running: refresh until it is done. */
  protected readonly running = computed(() =>
    this.runs().some((r) => r.status === 'queued' || r.status === 'running'),
  );
  protected readonly busy = computed(() => this.starting() || this.running());

  private readonly searches = new Subject<string>();
  private poll?: Subscription;

  constructor() {
    this.load();
    this.searches
      .pipe(
        debounceTime(300),
        filter(() => this.selected() !== null),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.problemsPage.set(0);
        this.loadProblems();
      });
  }

  protected start(dryRun: boolean): void {
    if (dryRun) {
      this.queue(true);
      return;
    }
    confirmAction(this.dialog, {
      title: 'Sync employees from the ERP?',
      message:
        'New workers are added and existing ones are updated with the ERP values. Workers who left in the ERP are marked as left. This takes a few minutes.',
      confirmLabel: 'Sync now',
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        if (ok) this.queue(false);
      });
  }

  protected open(run: ErpSyncRun): void {
    this.selected.set(run);
    this.search.set('');
    this.problemsPage.set(0);
    this.loadProblems();
  }

  protected close(): void {
    this.selected.set(null);
    this.problems.set([]);
  }

  protected searchChanged(value: string): void {
    this.search.set(value);
    this.searches.next(value);
  }

  /** Every problem matching the search, not only the page on screen. */
  protected exportProblems(run: ErpSyncRun): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.gateway
      .exportErrors(run.id, this.search())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ blob, fileName }) => {
          this.exporting.set(false);
          saveBlob(blob, fileName);
          this.snackBar.open(`Downloaded ${fileName}`, 'Dismiss', { duration: 4000 });
        },
        error: (e: unknown) => {
          this.exporting.set(false);
          this.snackBar.open(apiErrorMessage(e, 'Could not prepare the Excel file.'), 'Dismiss', {
            duration: 6000,
          });
        },
      });
  }

  protected onRunsPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.load();
  }

  protected onProblemsPage(e: PageEvent): void {
    this.problemsPage.set(e.pageIndex);
    this.problemsPerPage.set(e.pageSize);
    this.loadProblems();
  }

  protected status(r: ErpSyncRun): { label: string; tone: Tone } {
    return STATUS[r.status];
  }

  protected trigger(r: ErpSyncRun): string {
    return TRIGGER[r.trigger];
  }

  protected count(r: ErpSyncRun, key: keyof NonNullable<ErpSyncRun['counts']>): string {
    const n = r.counts?.[key];
    return n === undefined ? '—' : n.toLocaleString('en');
  }

  protected when(value: string | null): string {
    return displayDateTime(value);
  }

  private queue(dryRun: boolean): void {
    this.starting.set(true);
    this.error.set(null);
    this.gateway
      .start(dryRun)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.starting.set(false);
          this.page.set(0);
          this.load();
        },
        error: (e: unknown) => {
          this.starting.set(false);
          this.error.set(apiErrorMessage(e));
        },
      });
  }

  private load(): void {
    this.poll?.unsubscribe();
    this.loading.set(this.runs().length === 0);
    this.gateway
      .runs(this.page() + 1, this.perPage)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.runs.set(res.data);
          this.meta.set(res.meta);
          this.total.set(res.meta.total);
          this.loading.set(false);
          const open = this.selected();
          if (open) this.selected.set(res.data.find((r) => r.id === open.id) ?? open);
          if (this.running()) this.schedulePoll();
        },
        error: (e: unknown) => {
          this.loading.set(false);
          this.error.set(apiErrorMessage(e));
        },
      });
  }

  private schedulePoll(): void {
    this.poll = timer(POLL_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load());
  }

  private loadProblems(): void {
    const run = this.selected();
    if (!run) return;
    this.gateway
      .errors(run.id, this.problemsPage() + 1, this.problemsPerPage(), this.search())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.problems.set(res.data);
          this.problemsTotal.set(res.meta.total);
        },
        error: (e: unknown) => this.error.set(apiErrorMessage(e)),
      });
  }
}
