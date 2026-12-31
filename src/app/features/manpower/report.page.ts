import { NgTemplateOutlet } from '@angular/common';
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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { Observable, filter, finalize, switchMap, tap } from 'rxjs';

import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { saveBlob } from '../../shared/files/file-viewer';
import { DateInput } from '../../shared/forms/date-input';
import { FieldError } from '../../shared/forms/field-error';
import { apiErrorMessage } from '../../shared/http/api-error';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { CountCard, CountCards } from '../../shared/ui/count-cards';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { Toast } from '../../shared/ui/toast';
import { businessToday, displayDate, displayDateTime } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { goodDate } from './approvals.page';
import { ReportGateway } from './report.gateway';
import {
  AbsentList,
  ManpowerReport,
  OwnAndSupplier,
  ReportOptions,
  TRADES,
  TeamState,
  addSums,
  hoursText,
} from './report.models';
import { chosenProject } from './review.models';
import { addDays } from './team-choice.dialog';

const TEAM_STATES: Record<
  TeamState,
  { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  approved: { label: 'Approved', tone: 'success' },
  sent: { label: 'With the engineer', tone: 'warning' },
  returned: { label: 'Sent back', tone: 'danger' },
  not_sent: { label: 'Not sent', tone: 'neutral' },
};

/** Absent people shown at first, and added by "Show more". */
const STEP = 50;

/** Daily manpower report (/manpower/report, manpower.view): who worked, by foreman and trade, and who was absent. */
@Component({
  selector: 'app-manpower-report-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    CountCards,
    DateInput,
    FieldError,
    NgTemplateOutlet,
    ReactiveFormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header
      title="Daily manpower report"
      subtitle="Who worked on a day, made from the punches and the foremen's teams"
    >
      <button
        *appHasPermission="'manpower.report.export'; project: project()"
        mat-stroked-button
        type="button"
        [disabled]="!project() || downloading()"
        (click)="download()"
      >
        <mat-icon>download</mat-icon>
        Excel
      </button>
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
        <mat-form-field class="register-date" subscriptSizing="dynamic">
          <mat-label>Date</mat-label>
          <input matInput type="date" [formControl]="dateBox" [min]="null" [max]="today" />
          <mat-error appFieldError="Choose a day" />
        </mat-form-field>
        @if (canSeeAbsent()) {
          <mat-button-toggle-group
            [value]="view()"
            (change)="asked.set($event.value)"
            hideSingleSelectionIndicator
            aria-label="Report or absent list"
          >
            <mat-button-toggle value="report">Report</mat-button-toggle>
            <mat-button-toggle value="absent">Absent</mat-button-toggle>
          </mat-button-toggle-group>
        }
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
      <mat-progress-bar mode="indeterminate" aria-label="Loading the report" />
    } @else {
      <div class="progress-spacer"></div>
    }

    <ng-template #sum let-s let-name="name">
      <td class="num" [class.zero]="s.people === 0" [attr.data-label]="name">
        @if (s.people === 0) {
          <span class="muted">–</span>
        } @else {
          {{ s.people }}
          <div class="muted small">{{ hours(s.minutes) }}</div>
        }
      </td>
    </ng-template>

    @if (view() === 'report' && report(); as r) {
      <app-count-cards [cards]="cards()" />

      @if (r.rows.length === 0) {
        <p class="empty">No labour punched at this project on {{ day(date()) }}.</p>
      } @else {
        <p class="note">
          <strong>Hours:</strong> {{ hours(both(r).minutes) }}, all people together. No break is
          taken off.
        </p>
        <p class="note">
          <strong>Teams:</strong> {{ teamsText() }}.
          @if (r.teams.approved < teamCount()) {
            The numbers can still change until all are approved.
          }
        </p>
        @if (r.no_hours > 0) {
          <p class="note">
            {{ r.no_hours }} {{ r.no_hours === 1 ? 'person is' : 'people are' }} counted without
            hours, because the out punch is missing.
          </p>
        }
      }
      @if (leftOut(); as text) {
        <p class="note muted">Not in these numbers: {{ text }}.</p>
      }

      @if (r.rows.length > 0) {
        <section class="panel panel--flush part" aria-label="By foreman">
          <h2>By foreman</h2>
          <div class="table-wrap">
            <table class="data-table stack">
              <caption class="sr-only">
                People and hours by foreman, work area, category and trade
              </caption>
              <thead>
                <tr>
                  <th scope="col">Foreman</th>
                  <th scope="col">Labour</th>
                  <th scope="col">Work area</th>
                  <th scope="col">Category</th>
                  @for (t of trades; track t.key) {
                    <th scope="col" class="num">{{ t.label }}</th>
                  }
                  <th scope="col" class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                @for (row of r.rows; track $index) {
                  <tr>
                    <td class="wrap">
                      {{ row.foreman ?? 'In no team' }}
                      @if (row.status; as s) {
                        <div>
                          <app-pill [tone]="states[s].tone">{{ states[s].label }}</app-pill>
                        </div>
                      }
                    </td>
                    <td class="wrap" data-label="Labour">{{ row.supplier ?? 'Pivot' }}</td>
                    <td class="wrap" data-label="Work area">{{ row.zone ?? '—' }}</td>
                    <td class="wrap" data-label="Category">{{ row.category ?? '—' }}</td>
                    @for (t of trades; track t.key) {
                      <ng-container
                        *ngTemplateOutlet="
                          sum;
                          context: { $implicit: row.trades[t.key], name: t.label }
                        "
                      />
                    }
                    <ng-container
                      *ngTemplateOutlet="sum; context: { $implicit: row.total, name: 'Total' }"
                    />
                  </tr>
                }
                <tr class="total">
                  <td colspan="4">Total</td>
                  @for (t of trades; track t.key) {
                    <ng-container
                      *ngTemplateOutlet="
                        sum;
                        context: { $implicit: r.trades[t.key], name: t.label }
                      "
                    />
                  }
                  <ng-container
                    *ngTemplateOutlet="sum; context: { $implicit: both(r), name: 'Total' }"
                  />
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      }

      @for (part of parts(); track part.title) {
        <section class="panel panel--flush part narrow" [attr.aria-label]="part.title">
          <h2>{{ part.title }}</h2>
          <div class="table-wrap">
            <table class="data-table stack">
              <caption class="sr-only">
                {{
                  part.title
                }}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{{ part.first }}</th>
                  <th scope="col" class="num">Pivot</th>
                  <th scope="col" class="num">Suppliers</th>
                  <th scope="col" class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                @for (row of part.rows; track row.name; let last = $last) {
                  <tr [class.total]="last">
                    <td>{{ row.name }}</td>
                    <ng-container
                      *ngTemplateOutlet="sum; context: { $implicit: row.own, name: 'Pivot' }"
                    />
                    <ng-container
                      *ngTemplateOutlet="
                        sum;
                        context: { $implicit: row.supplier, name: 'Suppliers' }
                      "
                    />
                    <ng-container
                      *ngTemplateOutlet="sum; context: { $implicit: both(row), name: 'Total' }"
                    />
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    }

    @if (view() === 'absent' && absent(); as a) {
      @if (a.present === 0) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">warning</mat-icon>
          No punch arrived from this project on {{ day(date()) }}. The machines may be off, or it
          was a day off.
        </div>
      }
      @if (date() === today) {
        <p class="note">Today is not over yet, so this list can still get shorter.</p>
      }
      @if (a.confirmation; as c) {
        <p class="note">
          <strong>Confirmed</strong> by {{ c.by }} on {{ dateTime(c.at) }}, with
          {{ c.people }} absent.
        </p>
        @if (c.added.length > 0) {
          <p class="note changed">Added since then: {{ c.added.join(', ') }}</p>
        }
        @if (c.removed.length > 0) {
          <p class="note changed">Removed since then: {{ c.removed.join(', ') }}</p>
        }
      } @else {
        <p class="note">Not confirmed yet.</p>
      }
      @if (a.elsewhere > 0 || a.on_leave > 0) {
        <p class="note muted">
          Not in this list: {{ a.elsewhere }} at another project, {{ a.on_leave }} on leave.
        </p>
      }
      <section class="panel panel--flush part" aria-label="Absent">
        <div class="head">
          <h2>Absent ({{ a.people.length }})</h2>
          @if (canConfirm() && needsConfirming(a)) {
            <button mat-flat-button type="button" (click)="confirm(a)">Confirm list</button>
          }
        </div>
        @if (a.people.length === 0) {
          <p class="empty">Nobody was absent.</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table stack">
              <caption class="sr-only">
                Absent people
              </caption>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Labour</th>
                  <th scope="col">Position / trade</th>
                  <th scope="col">Reason</th>
                </tr>
              </thead>
              <tbody>
                @for (p of a.people.slice(0, limit()); track p.punch_no) {
                  <tr>
                    <td class="wrap">
                      {{ p.name }}
                      <div class="muted small">{{ p.punch_no }}</div>
                    </td>
                    <td class="wrap" data-label="Labour">{{ p.supplier ?? 'Pivot' }}</td>
                    <td class="wrap" data-label="Position / trade">{{ p.trade ?? '—' }}</td>
                    <td class="wrap" data-label="Reason">{{ p.reason ?? '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (a.people.length > limit()) {
            <button mat-button type="button" (click)="more()">
              Show more ({{ a.people.length - limit() }})
            </button>
          }
        }
      </section>
    }
  `,
  styleUrls: ['../admin/admin.scss', '../hse/ui/register.scss', './stack-table.scss'],
  styles: `
    .part {
      margin-bottom: 16px;
    }
    .narrow {
      max-width: 720px;
    }
    h2 {
      margin: 0;
      padding: 12px 16px;
      font: var(--mat-sys-title-medium);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      padding-right: 16px;
    }
    .note {
      margin: 0 0 8px;
    }
    .note:last-of-type {
      margin-bottom: 16px;
    }
    .changed {
      overflow-wrap: anywhere;
      padding-left: 12px;
      border-left: 3px solid var(--mat-sys-error);
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
    .small {
      font-size: 12px;
    }
    .data-table .num {
      text-align: right;
      white-space: nowrap;
    }
    .total td {
      font-weight: 600;
      background: var(--mat-sys-surface-container);
    }
    @media (max-width: 600px) {
      .zero {
        display: none;
      }
      .data-table .num div {
        display: inline;
      }
      .total {
        background: var(--mat-sys-surface-container);
      }
    }
  `,
})
export class ManpowerReportPage {
  private readonly auth = inject(AuthService);
  private readonly gateway = inject(ReportGateway);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = projectLabel;
  protected readonly day = displayDate;
  protected readonly dateTime = displayDateTime;
  protected readonly hours = hoursText;
  protected readonly trades = TRADES;
  protected readonly states = TEAM_STATES;
  protected readonly today = businessToday();

  // Yesterday: the hours are known only when the day is over.
  protected readonly dateBox = new FormControl(addDays(this.today, -1), { nonNullable: true });
  protected readonly date = toSignal(goodDate(this.dateBox), { initialValue: this.dateBox.value });
  protected readonly options = signal<ReportOptions | null>(null);
  protected readonly projects = computed(() => this.options()?.projects ?? []);
  protected readonly picked = signal<string | null>(null);
  protected readonly project = computed(() =>
    chosenProject(this.projects(), this.picked(), this.context.selectedId()),
  );
  protected readonly canSeeAbsent = computed(() =>
    this.auth.can('manpower.absent.view', this.project()),
  );
  protected readonly asked = signal<'report' | 'absent'>('report');
  protected readonly view = computed(() => (this.canSeeAbsent() ? this.asked() : 'report'));
  protected readonly limit = signal(STEP);

  protected readonly report = signal<ManpowerReport | null>(null);
  protected readonly absent = signal<AbsentList | null>(null);
  protected readonly loading = signal(false);
  protected readonly downloading = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly version = signal(0); // +1 loads again

  protected readonly canConfirm = computed(
    () => this.date() < this.today && this.auth.can('manpower.absent.confirm', this.project()),
  );

  protected readonly cards = computed<readonly CountCard[]>(() => {
    const r = this.report();
    const all = r && this.both(r);
    return [
      { label: 'Labour present', value: all?.people ?? null, icon: 'groups' },
      { label: 'Pivot', value: r?.own.people ?? null, icon: 'engineering' },
      { label: 'Suppliers', value: r?.supplier.people ?? null, icon: 'group_add' },
    ];
  });

  protected readonly teamCount = computed(() => {
    const t = this.report()?.teams;
    return t ? t.approved + t.sent + t.returned + t.not_sent : 0;
  });

  protected readonly teamsText = computed(() => {
    const t = this.report()?.teams;
    if (!t || this.teamCount() === 0) return 'no foreman has chosen a team';
    return (Object.keys(TEAM_STATES) as TeamState[])
      .filter((s) => t[s] > 0)
      .map((s) => `${t[s]} ${TEAM_STATES[s].label.toLowerCase()}`)
      .join(', ');
  });

  protected readonly leftOut = computed(() => {
    const o = this.report()?.left_out;
    if (!o) return '';
    return [
      [o.staff, 'staff'],
      [o.unknown, 'with no name in the app'],
      [o.no_punch, 'chosen by a foreman but without a punch'],
      [o.no_project, 'at a shared gate, project not known'],
    ]
      .filter(([n]) => Number(n) > 0)
      .map(([n, text]) => `${n} ${text}`)
      .join(', ');
  });

  protected readonly parts = computed(() => {
    const r = this.report();
    if (!r) return [];
    const total = (name: string, rows: readonly OwnAndSupplier[]) => ({
      name,
      own: addSums(rows.map((x) => x.own)),
      supplier: addSums(rows.map((x) => x.supplier)),
    });
    return [
      {
        title: 'By category',
        first: 'Category',
        total: 'Total',
        rows: r.categories.map((c) => ({ ...c, name: c.category ?? 'Not given (in no team)' })),
      },
      {
        // Only for a project whose work areas are part of packages.
        title: 'By package',
        first: 'Package',
        total: 'Total',
        rows: (r.packages ?? []).map((p) => ({
          ...p,
          name: p.package ?? 'No package (or in no team)',
        })),
      },
      {
        title: 'Month so far',
        first: 'Date',
        // Someone who worked on ten days counts ten times.
        total: 'Total man-days',
        rows: r.month.map((d) => ({ ...d, name: displayDate(d.date) })),
      },
    ]
      .filter((p) => p.rows.length > 0)
      .map((p) => ({ ...p, rows: [...p.rows, total(p.total, p.rows)] }));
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

    effect((onCleanup) => {
      const project = this.project();
      const date = this.date();
      const view = this.view();
      this.version();
      if (!project) return;
      untracked(() => {
        this.loading.set(true);
        this.error.set(null);
        this.limit.set(STEP);
      });
      const failed = (err: unknown) => {
        this.report.set(null);
        this.absent.set(null);
        this.error.set(apiErrorMessage(err, 'Could not load the report.'));
      };
      const load: Observable<unknown> =
        view === 'report'
          ? this.gateway.report(project, date).pipe(tap((r) => this.report.set(r)))
          : this.gateway.absent(project, date).pipe(tap((a) => this.absent.set(a)));
      const sub = load.pipe(finalize(() => this.loading.set(false))).subscribe({ error: failed });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected both(x: OwnAndSupplier) {
    return addSums([x.own, x.supplier]);
  }

  /** Not confirmed yet, or the list changed after it. */
  protected needsConfirming(a: AbsentList): boolean {
    const c = a.confirmation;
    return c === null || c.added.length > 0 || c.removed.length > 0;
  }

  protected more(): void {
    this.limit.update((n) => n + STEP);
  }

  protected download(): void {
    const project = this.project();
    if (!project) return;
    const date = this.date();
    const code = this.projects().find((p) => p.id === project)?.code ?? 'project';
    this.downloading.set(true);
    this.gateway
      .excel(project, date)
      .pipe(
        finalize(() => this.downloading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (blob) => saveBlob(blob, `daily-manpower-${code.toLowerCase()}-${date}.xlsx`),
        error: (err: unknown) =>
          this.toast.error(apiErrorMessage(err, 'Could not make the Excel file.')),
      });
  }

  protected confirm(list: AbsentList): void {
    const project = this.project();
    if (!project) return;
    const date = this.date();
    const n = list.people.length;
    confirmAction(this.dialog, {
      title: `Confirm the absent list of ${displayDate(date)}?`,
      message: `${n} ${n === 1 ? 'person was' : 'people were'} absent. Your name and the time are saved with the list.`,
      confirmLabel: 'Confirm',
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.gateway.confirmAbsent(project, date, n)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.toast.success('Absent list confirmed.');
          this.version.update((v) => v + 1);
        },
        error: (err: unknown) => {
          this.toast.error(apiErrorMessage(err, 'Could not confirm the list.'));
          this.version.update((v) => v + 1);
        },
      });
  }
}
