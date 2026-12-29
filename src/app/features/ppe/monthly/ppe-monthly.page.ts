import { DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { saveBlob } from '../../../shared/files/file-viewer';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill } from '../../../shared/ui/pill';
import { displayDate } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { PpeGateway } from '../ppe.gateway';
import { PpeDeduction, PpeMonthlyQuery, PpeMonthlySummary } from '../ppe.models';

/** How many months back the Month list goes. */
const MONTHS_BACK = 24;

/** "2026-12" for a date, in the browser's time zone. */
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** This month first, then the ones before it: { value: "2026-12", label: "December 2026" }. */
export function monthChoices(today: Date, count = MONTHS_BACK): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    out.push({
      value: monthKey(d),
      label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
    });
  }
  return out;
}

/**
 * Monthly PPE report (/ppe/monthly, ppe.reports.view): what was given in a
 * month per item and colour / size, per reason and per project, and the
 * deductions (worker or subcontractor), like the sites' monthly issue sheets.
 * Download Excel gives all of it as one file.
 */
@Component({
  selector: 'app-ppe-monthly-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTooltipModule,
    Card,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header title="Monthly PPE report" [subtitle]="subtitle()">
      @if (canExport()) {
        <button
          mat-flat-button
          type="button"
          [disabled]="downloading() || !summary()"
          (click)="download()"
        >
          <mat-icon>download</mat-icon>
          {{ downloading() ? 'Preparing…' : 'Download Excel' }}
        </button>
      }
    </app-page-header>

    <div class="register-filters">
      <div class="register-filters__group">
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Month</mat-label>
          <mat-select [value]="month()" (valueChange)="month.set($event)">
            @for (m of months; track m.value) {
              <mat-option [value]="m.value">{{ m.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Workers</mat-label>
          <mat-select [value]="workers() ?? 'all'" (valueChange)="setWorkers($event)">
            <mat-option value="all">All workers</mat-option>
            <mat-option value="employees">Our employees</mat-option>
            <mat-option value="subcontractors">Subcontractors</mat-option>
          </mat-select>
        </mat-form-field>
      </div>
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    @if (summary(); as s) {
      <p class="register-totals" aria-live="polite">
        <app-pill tone="info">{{ s.totals.qty | number }} pieces given</app-pill>
        <app-pill tone="neutral"
          >{{ s.totals.workers | number }}
          {{ s.totals.workers === 1 ? 'worker' : 'workers' }}</app-pill
        >
        <app-pill [tone]="s.totals.deduction_count > 0 ? 'warning' : 'neutral'"
          >AED {{ s.totals.deductions | number: '1.2-2' }} deductions</app-pill
        >
      </p>
    }

    <div class="stack">
      <app-card
        flush
        title="PPE given"
        subtitle="Pieces given in the month, per item and colour / size. PPE brought from another project is not counted."
      >
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading the month" />
        }
        @if (summary(); as s) {
          @if (s.items.length === 0) {
            <p class="empty">No PPE was given in {{ monthLabel() }}.</p>
          } @else {
            <div class="table-wrap">
              <table class="data-table">
                <caption class="sr-only">
                  PPE given
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Colour / size</th>
                    <th scope="col">ERP code</th>
                    <th scope="col" class="num">Our employees</th>
                    <th scope="col" class="num">Subcontractors</th>
                    <th scope="col" class="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of s.items; track $index) {
                    <tr>
                      <td>{{ r.item?.name ?? '—' }}</td>
                      <td>{{ r.variant ?? 'Not set' }}</td>
                      <td class="mono">{{ r.erp_item_code ?? '—' }}</td>
                      <td class="num">{{ r.employees | number }}</td>
                      <td class="num">{{ r.subcontractors | number }}</td>
                      <td class="num">
                        <strong>{{ r.total | number }}</strong>
                      </td>
                    </tr>
                  }
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colspan="3">Total</th>
                    <td class="num">{{ itemTotals().employees | number }}</td>
                    <td class="num">{{ itemTotals().subcontractors | number }}</td>
                    <td class="num">{{ itemTotals().total | number }}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          }
        }
      </app-card>

      @if (summary(); as s) {
        @if (s.reasons.length > 0) {
          <div class="pair" [class.pair--single]="!showProjects()">
            <app-card flush title="By reason" subtitle="Why the PPE was given.">
              <div class="table-wrap">
                <table class="data-table">
                  <caption class="sr-only">
                    By reason
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Reason</th>
                      <th scope="col" class="num">Times given</th>
                      <th scope="col" class="num">Pieces</th>
                      <th scope="col" class="num">Deductions (AED)</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (r of s.reasons; track $index) {
                      <tr>
                        <td class="wrap">{{ r.reason?.name ?? 'No reason' }}</td>
                        <td class="num">{{ r.issues | number }}</td>
                        <td class="num">{{ r.qty | number }}</td>
                        <td class="num">
                          {{ r.deductions ? (r.deductions | number: '1.2-2') : '—' }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </app-card>

            @if (showProjects()) {
              <app-card flush title="By project" subtitle="What each site gave.">
                <div class="table-wrap">
                  <table class="data-table">
                    <caption class="sr-only">
                      By project
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Project</th>
                        <th scope="col" class="num">Times given</th>
                        <th scope="col" class="num">Pieces</th>
                        <th scope="col" class="num">Deductions (AED)</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (r of s.projects; track $index) {
                        <tr>
                          <td class="wrap">
                            @if (r.project; as p) {
                              <span class="mono">{{ p.code }}</span>
                              <span class="muted"> · {{ p.name }}</span>
                            }
                          </td>
                          <td class="num">{{ r.issues | number }}</td>
                          <td class="num">{{ r.qty | number }}</td>
                          <td class="num">
                            {{ r.deductions ? (r.deductions | number: '1.2-2') : '—' }}
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </app-card>
            }
          </div>
        }
      }

      <app-card flush title="Deductions" [subtitle]="deductionSubtitle()">
        @if (deductionsLoading()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading deductions" />
        }
        @if (!deductionsLoading() && deductions().length === 0) {
          <p class="empty">No deductions in {{ monthLabel() }}.</p>
        } @else if (deductions().length > 0) {
          <div class="table-wrap">
            <table class="data-table">
              <caption class="sr-only">
                Deductions
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Worker</th>
                  <th scope="col">Project</th>
                  <th scope="col">Charged to</th>
                  <th scope="col">PPE</th>
                  <th scope="col">Reason</th>
                  <th scope="col" class="num">AED</th>
                </tr>
              </thead>
              <tbody>
                @for (d of deductions(); track d.id) {
                  <tr>
                    <td class="nowrap">{{ date(d.issued_on) }}</td>
                    <td>
                      @if (d.employee; as e) {
                        <a
                          class="row-link"
                          [routerLink]="['/employees', e.id]"
                          [queryParams]="{ section: 'ppe' }"
                          >{{ e.full_name }}</a
                        >
                        <div class="mono muted">{{ e.employee_no }}</div>
                      } @else if (d.subcontractor; as sc) {
                        {{ sc.worker_name ?? '—' }}
                        @if (sc.worker_id_no) {
                          <div class="mono muted">{{ sc.worker_id_no }}</div>
                        }
                      }
                    </td>
                    <td>
                      @if (d.project; as p) {
                        <span [matTooltip]="p.name">{{ p.code }}</span>
                      } @else {
                        —
                      }
                    </td>
                    <td class="wrap">{{ chargedTo(d) }}</td>
                    <td class="wrap">{{ d.items_text }}</td>
                    <td class="wrap">{{ d.reason?.name ?? '—' }}</td>
                    <td class="num">
                      <strong>{{ d.amount | number: '1.2-2' }}</strong>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        @if (deductionTotal() > perPage()) {
          <mat-paginator
            [length]="deductionTotal()"
            [pageIndex]="page()"
            [pageSize]="perPage()"
            [pageSizeOptions]="[25, 50, 100]"
            (page)="onPage($event)"
            aria-label="Deduction pages"
          />
        }
      </app-card>
    </div>
  `,
  styleUrls: ['../../admin/admin.scss', '../../hse/ui/register.scss'],
  styles: `
    .stack {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .pair {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
      gap: 16px;
      align-items: start;
    }
    .pair--single {
      grid-template-columns: minmax(0, 760px);
    }
    .register-totals {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 0 0 12px;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
    div.muted {
      font-size: 12px;
    }
    .data-table th.num,
    .data-table td.num {
      text-align: right;
    }
    .data-table tfoot th,
    .data-table tfoot td {
      font-weight: 600;
      border-top: 1px solid var(--mat-sys-outline-variant);
    }
    .data-table tfoot th {
      text-align: left;
      text-transform: none;
      letter-spacing: normal;
      font-size: inherit;
      color: inherit;
      background: transparent;
    }
    .data-table td.wrap {
      min-width: 100px;
      max-width: 280px;
    }
  `,
})
export class PpeMonthlyPage {
  private readonly gateway = inject(PpeGateway);
  private readonly auth = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly projectContext = inject(ProjectContextService);
  /** The file holds the projects where the user may export: the picked one, or any. */
  protected readonly canExport = computed(() =>
    this.auth.can('ppe.reports.export', this.projectContext.selectedId()),
  );

  protected readonly date = displayDate;
  protected readonly months = monthChoices(new Date());

  protected readonly month = signal(this.months[0].value);
  protected readonly workers = signal<PpeMonthlyQuery['workers']>(null);
  protected readonly page = signal(0);
  protected readonly perPage = signal(50);

  protected readonly summary = signal<PpeMonthlySummary | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly deductions = signal<readonly PpeDeduction[]>([]);
  protected readonly deductionTotal = signal(0);
  protected readonly deductionAmount = signal(0);
  protected readonly deductionsLoading = signal(true);
  protected readonly downloading = signal(false);

  private readonly query = computed<PpeMonthlyQuery>(() => ({
    month: this.month(),
    project: this.projectContext.selectedId(),
    workers: this.workers(),
  }));

  protected readonly monthLabel = computed(
    () => this.months.find((m) => m.value === this.month())?.label ?? this.month(),
  );

  /** By project only when all projects are shown. */
  protected readonly showProjects = computed(() => this.projectContext.selectedId() === null);

  protected readonly itemTotals = computed(() => {
    const items = this.summary()?.items ?? [];
    return {
      employees: items.reduce((sum, r) => sum + r.employees, 0),
      subcontractors: items.reduce((sum, r) => sum + r.subcontractors, 0),
      total: items.reduce((sum, r) => sum + r.total, 0),
    };
  });

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `${this.monthLabel()} · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  protected readonly deductionSubtitle = computed(() => {
    const n = this.deductionTotal();
    const amount = this.deductionAmount().toLocaleString('en-GB', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return n === 0
      ? 'PPE a worker or a subcontractor pays for.'
      : `${n} ${n === 1 ? 'deduction' : 'deductions'} · AED ${amount} · Charged to Worker means taken from the salary.`;
  });

  constructor() {
    effect((onCleanup) => {
      const query = this.query();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.monthly(query).subscribe({
        next: (s) => {
          this.summary.set(s);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.summary.set(null);
          this.error.set(apiErrorMessage(err, 'Could not load the monthly report.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    effect((onCleanup) => {
      const query = this.query();
      const page = this.page() + 1;
      const perPage = this.perPage();
      untracked(() => this.deductionsLoading.set(true));
      const sub = this.gateway.monthlyDeductions(query, page, perPage).subscribe({
        next: (r) => {
          this.deductions.set(r.data);
          this.deductionTotal.set(r.meta.total);
          this.deductionAmount.set(r.totals.amount);
          this.deductionsLoading.set(false);
        },
        error: (err: unknown) => {
          this.deductions.set([]);
          this.deductionTotal.set(0);
          this.deductionAmount.set(0);
          this.error.set(apiErrorMessage(err, 'Could not load the deductions.'));
          this.deductionsLoading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    // A new month, project or worker group starts the deductions again at page 1.
    effect(() => {
      this.query();
      untracked(() => this.page.set(0));
    });
  }

  protected setWorkers(value: 'all' | 'employees' | 'subcontractors'): void {
    this.workers.set(value === 'all' ? null : value);
  }

  /** Who pays: the worker (from the salary) or the subcontractor. */
  protected chargedTo(d: PpeDeduction): string {
    return d.subcontractor?.name ?? 'Worker';
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  protected download(): void {
    if (this.downloading()) return;
    this.downloading.set(true);
    this.gateway.downloadMonthly(this.query()).subscribe({
      next: ({ blob, fileName }) => {
        this.downloading.set(false);
        saveBlob(blob, fileName);
        this.snackBar.open(`Downloaded ${fileName}`, 'Dismiss', { duration: 4000 });
      },
      error: (err: unknown) => {
        this.downloading.set(false);
        this.snackBar.open(apiErrorMessage(err, 'Could not prepare the Excel file.'), 'Dismiss', {
          duration: 6000,
        });
      },
    });
  }
}
