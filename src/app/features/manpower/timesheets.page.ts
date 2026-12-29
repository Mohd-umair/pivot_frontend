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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { filter, finalize } from 'rxjs';

import { Permission } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { CountCard, CountCards } from '../../shared/ui/count-cards';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { Toast } from '../../shared/ui/toast';
import { businessToday, displayDate, displayDateTime } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { lastMonths, monthName } from './month.models';
import { askReason } from './reason.dialog';
import { hoursText } from './report.models';
import { chosenProject } from './review.models';
import { TimesheetUploadData, TimesheetUploadDialog } from './timesheet-upload.dialog';
import { TimesheetGateway } from './timesheet.gateway';
import {
  DIFFERENCES,
  Difference,
  SupplierMonth,
  TimesheetMonth,
  TimesheetOptions,
  TimesheetWorker,
} from './timesheet.models';

/** Workers shown at first, and added by "Show more". */
const STEP = 50;

/** Supplier timesheets (/manpower/timesheets, manpower.view): what suppliers wrote against the punches. */
@Component({
  selector: 'app-supplier-timesheets-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CountCards,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatSelectModule,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header
      title="Supplier timesheets"
      subtitle="The hours the suppliers wrote, next to the punches"
    >
      @if (canUpload()) {
        <button mat-flat-button type="button" (click)="upload()">
          <mat-icon>upload</mat-icon>
          Upload timesheet
        </button>
      }
    </app-page-header>

    <div class="register-filters">
      <div class="register-filters__group">
        @if (projects().length > 1) {
          <mat-form-field class="register-select" subscriptSizing="dynamic">
            <mat-label>Project</mat-label>
            <mat-select [value]="project()" (valueChange)="picked.set($event)">
              @for (p of projects(); track p.id) {
                <mat-option [value]="p.id">{{ label(p) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        } @else if (projects()[0]; as only) {
          <strong>{{ label(only) }}</strong>
        }
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Month</mat-label>
          <mat-select [value]="month()" (valueChange)="month.set($event)">
            @for (m of months; track m) {
              <mat-option [value]="m">{{ monthText(m) }}</mat-option>
            }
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
    @if (options() && !project()) {
      <p class="empty">{{ projects().length ? 'Choose your project.' : 'You have no project.' }}</p>
    }
    @if (loading()) {
      <mat-progress-bar mode="indeterminate" aria-label="Loading the timesheets" />
    } @else {
      <div class="progress-spacer"></div>
    }

    @if (answer(); as a) {
      @if (a.closed) {
        <p class="note">{{ monthText(month()) }} is confirmed, so nothing can be changed.</p>
      }

      @if (supplier(); as s) {
        <button mat-button type="button" class="back" (click)="opened.set(null)">
          <mat-icon>arrow_back</mat-icon>
          All suppliers
        </button>
        <section class="panel panel--flush part" [attr.aria-label]="s.supplier">
          <div class="head">
            <h2>{{ s.supplier }}</h2>
            @if (s.timesheet) {
              <mat-button-toggle-group
                [value]="all()"
                (change)="show($event.value)"
                hideSingleSelectionIndicator
                aria-label="Which workers"
              >
                <mat-button-toggle [value]="false">With a difference</mat-button-toggle>
                <mat-button-toggle [value]="true">All workers</mat-button-toggle>
              </mat-button-toggle-group>
            }
          </div>
          @if (s.timesheet; as t) {
            <p class="line muted">{{ t.file }}, uploaded by {{ t.by }} on {{ dateTime(t.at) }}</p>
          } @else {
            <p class="line">No timesheet for this month yet. Only the punches are shown.</p>
          }
          @if (people().length === 0) {
            <p class="empty">Every worker agrees with the punches.</p>
          } @else {
            <div class="table-wrap">
              <table class="data-table stack">
                <caption class="sr-only">
                  Workers of
                  {{
                    s.supplier
                  }}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Worker</th>
                    <th scope="col" class="num">Timesheet</th>
                    <th scope="col" class="num">Punches</th>
                    <th scope="col">Differences</th>
                    <th scope="col"><span class="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (w of people().slice(0, limit()); track w.punch_no) {
                    <tr>
                      <td class="wrap">
                        {{ w.name }}
                        <div class="muted small">
                          {{ w.punch_no }}
                          @if (w.trade) {
                            · {{ w.trade }}
                          }
                        </div>
                        @if (w.note) {
                          <div class="small odd">{{ w.note }}</div>
                        }
                      </td>
                      <td class="num" data-label="Timesheet">
                        @if (s.timesheet) {
                          {{ days(w.theirs.days) }}
                          <div class="muted small">{{ hours(w.theirs.minutes) }}</div>
                        } @else {
                          —
                        }
                      </td>
                      <td class="num" data-label="Punches">
                        {{ days(w.ours.days) }}
                        <div class="muted small">{{ hours(w.ours.minutes) }}</div>
                      </td>
                      <td class="wrap differences">
                        @for (d of w.differences; track d.day) {
                          <div>
                            <strong>{{ day(d) }}</strong> {{ text(d) }}
                          </div>
                        } @empty {
                          <span class="muted">{{ s.timesheet ? 'None' : '—' }}</span>
                        }
                        @if (w.settled; as x) {
                          <div class="small settled">
                            <app-pill tone="success">Settled</app-pill>
                            {{ x.reason }} ({{ x.by }}, {{ dateTime(x.at) }})
                          </div>
                        }
                      </td>
                      <td class="actions">
                        @if (canSettle() && w.differences.length > 0 && !w.settled) {
                          <button mat-stroked-button type="button" (click)="settle(s, w)">
                            Settle
                          </button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (people().length > limit()) {
              <button mat-button type="button" (click)="more()">
                Show more ({{ people().length - limit() }})
              </button>
            }
          }
        </section>
      } @else {
        <app-count-cards [cards]="cards()" />
        @if (a.suppliers.length === 0) {
          <p class="empty">
            No supplier worker punched here in {{ monthText(month()) }}, and there is no timesheet.
          </p>
        } @else {
          <section class="panel panel--flush part" aria-label="Suppliers">
            <div class="table-wrap">
              <table class="data-table stack">
                <caption class="sr-only">
                  Suppliers with their timesheet and the punches
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Supplier</th>
                    <th scope="col" class="num">Workers</th>
                    <th scope="col" class="num">Timesheet</th>
                    <th scope="col" class="num">Punches</th>
                    <th scope="col">Differences</th>
                    <th scope="col"><span class="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of a.suppliers; track s.id) {
                    <tr>
                      <td class="wrap">{{ s.supplier }}</td>
                      <td class="num" data-label="Workers">{{ s.workers }}</td>
                      <td class="num" data-label="Timesheet">
                        @if (s.timesheet) {
                          {{ days(s.theirs.days) }}
                          <div class="muted small">{{ hours(s.theirs.minutes) }}</div>
                        } @else {
                          —
                        }
                      </td>
                      <td class="num" data-label="Punches">
                        {{ days(s.ours.days) }}
                        <div class="muted small">{{ hours(s.ours.minutes) }}</div>
                      </td>
                      <td>
                        @if (!s.timesheet) {
                          <app-pill tone="neutral">No timesheet</app-pill>
                        } @else if (s.open > 0) {
                          <app-pill tone="warning">
                            {{ s.open }} {{ s.open === 1 ? 'worker differs' : 'workers differ' }}
                          </app-pill>
                        } @else {
                          <app-pill tone="success">
                            {{ s.settled > 0 ? s.settled + ' settled' : 'Agrees' }}
                          </app-pill>
                        }
                      </td>
                      <td class="actions">
                        <button
                          mat-stroked-button
                          type="button"
                          [attr.aria-label]="'Open ' + s.supplier"
                          (click)="open(s.id, !s.timesheet)"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }
      }
    }
  `,
  styleUrls: [
    '../admin/admin.scss',
    '../hse/ui/register.scss',
    './stack-table.scss',
    './month-page.scss',
  ],
  styles: `
    .back {
      margin-bottom: 8px;
    }
    .line {
      margin: 0;
      padding: 0 16px 12px;
      overflow-wrap: anywhere;
    }
    .odd {
      color: var(--mat-sys-error);
    }
    .settled {
      margin-top: 4px;
    }
    @media (max-width: 600px) {
      .stack.data-table td.differences {
        flex: 1 1 100%;
      }
    }
  `,
})
export class SupplierTimesheetsPage {
  private readonly auth = inject(AuthService);
  private readonly gateway = inject(TimesheetGateway);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = projectLabel;
  protected readonly monthText = monthName;
  protected readonly dateTime = displayDateTime;
  protected readonly hours = hoursText;

  protected readonly months = lastMonths(businessToday());
  protected readonly month = signal(this.months[1]);
  protected readonly options = signal<TimesheetOptions | null>(null);
  protected readonly projects = computed(() => this.options()?.projects ?? []);
  protected readonly picked = signal<string | null>(null);
  protected readonly project = computed(() =>
    chosenProject(this.projects(), this.picked(), this.context.selectedId()),
  );

  protected readonly answer = signal<TimesheetMonth | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly version = signal(0); // +1 loads again

  /** The supplier whose workers are shown; null = the list of suppliers. */
  protected readonly opened = signal<string | null>(null);
  protected readonly all = signal(false);
  protected readonly limit = signal(STEP);
  protected readonly supplier = computed(
    () => this.answer()?.suppliers.find((s) => s.id === this.opened()) ?? null,
  );
  protected readonly people = computed(() => {
    const people = this.supplier()?.people ?? [];
    return this.all() ? people : people.filter((p) => p.differences.length > 0);
  });

  protected readonly canUpload = computed(() => this.canChange('manpower.timesheets.import'));
  protected readonly canSettle = computed(() => this.canChange('manpower.timesheets.settle'));

  protected readonly cards = computed<readonly CountCard[]>(() => {
    const s = this.answer()?.suppliers;
    return [
      { label: 'Suppliers', value: s?.length ?? null, icon: 'group_add' },
      {
        label: 'No timesheet',
        value: s?.filter((x) => !x.timesheet).length ?? null,
        icon: 'description',
      },
      {
        label: 'Workers who differ',
        value: s?.reduce((n, x) => n + x.open, 0) ?? null,
        icon: 'rule',
      },
    ];
  });

  constructor() {
    this.gateway
      .options()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (o) => this.options.set(o),
        error: (err: unknown) =>
          this.error.set(apiErrorMessage(err, 'Could not load your projects.')),
      });

    let shown = '';
    effect((onCleanup) => {
      const project = this.project();
      const month = this.month();
      this.version();
      if (!project) return;
      untracked(() => {
        this.loading.set(true);
        this.error.set(null);
        if (shown !== `${project}|${month}`) {
          this.answer.set(null);
          this.opened.set(null);
        }
        shown = `${project}|${month}`;
      });
      const sub = this.gateway
        .month(project, month)
        .pipe(finalize(() => this.loading.set(false)))
        .subscribe({
          next: (a) => this.answer.set(a),
          error: (err: unknown) => {
            this.answer.set(null);
            this.error.set(apiErrorMessage(err, 'Could not load the timesheets.'));
          },
        });
      onCleanup(() => sub.unsubscribe());
    });
  }

  /** Not after the month is confirmed. */
  private canChange(permission: Permission): boolean {
    return this.answer()?.closed === false && this.auth.can(permission, this.project());
  }

  protected days(n: number): string {
    return `${n.toLocaleString('en')} ${n === 1 ? 'day' : 'days'}`;
  }

  protected day(d: Difference): string {
    return displayDate(`${this.month()}-${String(d.day).padStart(2, '0')}`).slice(0, 6);
  }

  protected text(d: Difference): string {
    const hours = [
      d.theirs === null ? '' : `timesheet ${hoursText(d.theirs)}`,
      d.ours === null ? '' : `punches ${hoursText(d.ours)}`,
      d.elsewhere === null ? '' : `punched at ${d.elsewhere}`,
    ].filter(Boolean);
    return `${DIFFERENCES[d.kind]} (${hours.join(', ')})`;
  }

  protected open(id: string, all = false): void {
    this.opened.set(id);
    this.show(all);
  }

  protected show(all: boolean): void {
    this.all.set(all);
    this.limit.set(STEP);
  }

  protected more(): void {
    this.limit.update((n) => n + STEP);
  }

  protected upload(): void {
    const project = this.projects().find((p) => p.id === this.project());
    if (!project) return;
    this.dialog
      .open<TimesheetUploadDialog, TimesheetUploadData, string>(TimesheetUploadDialog, {
        data: {
          project: project.id,
          projectLabel: projectLabel(project),
          month: this.month(),
          suppliers: this.options()?.suppliers ?? [],
          supplier: this.opened(),
        },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((supplier) => {
        this.toast.success('Timesheet saved.');
        this.open(supplier);
        this.reload();
      });
  }

  protected settle(s: SupplierMonth, w: TimesheetWorker): void {
    const project = this.project();
    if (!project) return;
    const key = { project, month: this.month(), supplier: s.id };
    askReason(this.dialog, {
      title: 'Settle the differences',
      about: [
        `${w.name} · ${w.punch_no} · ${s.supplier}`,
        ...w.differences.map((d) => `${this.day(d)}: ${this.text(d)}`),
        'The punches count, not the timesheet.',
      ],
      label: 'Reason',
      button: 'Save',
      save: (reason) => this.gateway.settle(key, w.punch_no, w.differences.length, reason),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast.success(`${w.name} settled.`);
        this.reload();
      });
  }

  private reload(): void {
    this.version.update((v) => v + 1);
  }
}
