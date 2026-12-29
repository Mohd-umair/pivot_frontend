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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { finalize } from 'rxjs';

import { HasPermissionDirective } from '../../core/auth/has-permission.directive';
import { ProjectContextService } from '../../core/project/project-context.service';
import { saveBlob } from '../../shared/files/file-viewer';
import { apiErrorMessage } from '../../shared/http/api-error';
import { CountCard, CountCards } from '../../shared/ui/count-cards';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { Toast } from '../../shared/ui/toast';
import { businessToday, displayDate, displayDateTime } from '../../shared/util/dates';
import { projectLabel } from '../../shared/util/project-label';
import { MonthGateway } from './month.gateway';
import { MonthOptions, MonthRecord, lastMonths, monthName } from './month.models';
import { askReason } from './reason.dialog';
import { OwnAndSupplier, addSums, hoursText } from './report.models';
import { chosenProject } from './review.models';

/** Monthly record (/manpower/month, manpower.view): man-days of a month, confirmed by the site before the final report. */
@Component({
  selector: 'app-month-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HasPermissionDirective,
    CountCards,
    NgTemplateOutlet,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatSelectModule,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header
      title="Monthly record"
      subtitle="All labour of a month, confirmed before the final report"
    >
      <button
        *appHasPermission="'manpower.month.export'; project: project()"
        mat-stroked-button
        type="button"
        [disabled]="!record()?.confirmation || downloading()"
        (click)="download()"
      >
        <mat-icon>download</mat-icon>
        Final report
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
      <mat-progress-bar mode="indeterminate" aria-label="Loading the month" />
    } @else {
      <div class="progress-spacer"></div>
    }

    <ng-template #sums let-row>
      @for (s of columns(row); track s.name) {
        <td class="num" [attr.data-label]="s.name">
          @if (s.sum.people === 0) {
            <span class="muted">–</span>
          } @else {
            {{ s.sum.people.toLocaleString('en') }}
            <div class="muted small">{{ hours(s.sum.minutes) }}</div>
          }
        </td>
      }
    </ng-template>

    @if (record(); as r) {
      <section class="panel part state" aria-label="Confirmation">
        <div>
          @if (r.confirmation; as c) {
            <p>
              <app-pill tone="success">Confirmed</app-pill>
              by {{ c.by }} on {{ dateTime(c.at) }}. The month is closed.
            </p>
            @if (c.note) {
              <p>Note: {{ c.note }}</p>
            }
            @if (c.now; as now) {
              <p class="changed">
                The attendance has changed since then: it is now
                {{ all(now).people.toLocaleString('en') }} man-days and
                {{ hours(all(now).minutes) }}. This page and the final report show what was
                confirmed.
              </p>
            }
          } @else {
            <p>
              <app-pill tone="warning">Not confirmed</app-pill>
              {{
                r.over
                  ? 'The final report can be made after the month is confirmed.'
                  : 'The month is not over yet.'
              }}
            </p>
          }
          @for (x of r.reopened; track x.at) {
            <p class="muted small">
              Confirmed by {{ x.confirmed_by }} on {{ dateTime(x.confirmed_at) }}, opened again by
              {{ x.by }} on {{ dateTime(x.at) }}: {{ x.reason }}
            </p>
          }
        </div>
        @if (r.confirmation) {
          <button
            *appHasPermission="'manpower.month.reopen'; project: project()"
            mat-stroked-button
            type="button"
            (click)="reopen()"
          >
            Open again
          </button>
        } @else if (r.over && all(r).people > 0) {
          <button
            *appHasPermission="'manpower.month.confirm'; project: project()"
            mat-flat-button
            type="button"
            [disabled]="r.open.differences > 0"
            (click)="confirm(r)"
          >
            Confirm month
          </button>
        }
      </section>

      <app-count-cards [cards]="cards()" />

      @if (all(r).people === 0) {
        <p class="empty">No labour punched at this project in {{ monthText(month()) }}.</p>
      } @else {
        <p class="note">
          <strong>Hours:</strong> {{ hours(all(r).minutes) }}, all people together. No break is
          taken off.
        </p>

        @if (open(); as list) {
          @if (list.length > 0) {
            <section class="panel part" aria-label="Still open">
              <h2 class="plain">
                {{ r.confirmation ? 'Still open when it was confirmed' : 'Still open' }}
              </h2>
              <ul>
                @for (o of list; track o) {
                  <li>{{ o }}</li>
                }
              </ul>
            </section>
          }
        }

        @if (r.suppliers.length > 0) {
          <section class="panel panel--flush part" aria-label="Suppliers">
            <h2>Suppliers</h2>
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
                  </tr>
                </thead>
                <tbody>
                  @for (s of r.suppliers; track s.id) {
                    <tr>
                      <td class="wrap">{{ s.supplier }}</td>
                      <td class="num" data-label="Workers">{{ s.workers }}</td>
                      <td class="num" data-label="Timesheet">
                        @if (s.timesheet) {
                          {{ s.theirs.days.toLocaleString('en') }}
                          <div class="muted small">{{ hours(s.theirs.minutes) }}</div>
                        } @else {
                          —
                        }
                      </td>
                      <td class="num" data-label="Punches">
                        {{ s.ours.days.toLocaleString('en') }}
                        <div class="muted small">{{ hours(s.ours.minutes) }}</div>
                      </td>
                      <td>
                        @if (!s.timesheet) {
                          <app-pill tone="neutral">No timesheet</app-pill>
                        } @else if (s.open > 0) {
                          <app-pill tone="warning">{{ s.open }} to settle</app-pill>
                        } @else {
                          <app-pill tone="success">
                            {{ s.settled > 0 ? s.settled + ' settled' : 'Agrees' }}
                          </app-pill>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }

        <section class="panel panel--flush part narrow" aria-label="Day by day">
          <h2>Day by day</h2>
          <div class="table-wrap">
            <table class="data-table stack">
              <caption class="sr-only">
                People and hours of each day
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col" class="num">Pivot</th>
                  <th scope="col" class="num">Suppliers</th>
                  <th scope="col" class="num">Total</th>
                </tr>
              </thead>
              <tbody>
                @for (d of r.days; track d.date) {
                  <tr>
                    <td>{{ day(d.date) }}</td>
                    <ng-container *ngTemplateOutlet="sums; context: { $implicit: d }" />
                  </tr>
                }
                <tr class="total">
                  <td>Total man-days</td>
                  <ng-container *ngTemplateOutlet="sums; context: { $implicit: r }" />
                </tr>
              </tbody>
            </table>
          </div>
        </section>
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
    .narrow {
      max-width: 720px;
    }
    .state {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .state > div {
      flex: 1 1 280px;
    }
    .state p {
      margin: 0 0 4px;
      overflow-wrap: anywhere;
    }
    .changed {
      padding-left: 12px;
      border-left: 3px solid var(--mat-sys-error);
    }
    .plain {
      padding: 0 0 8px;
    }
    ul {
      margin: 0;
      padding-left: 20px;
      list-style: disc;
    }
  `,
})
export class MonthPage {
  private readonly gateway = inject(MonthGateway);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(Toast);
  private readonly context = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly label = projectLabel;
  protected readonly monthText = monthName;
  protected readonly day = displayDate;
  protected readonly dateTime = displayDateTime;
  protected readonly hours = hoursText;

  protected readonly months = lastMonths(businessToday());
  protected readonly month = signal(this.months[1]);
  protected readonly options = signal<MonthOptions | null>(null);
  protected readonly projects = computed(() => this.options()?.projects ?? []);
  protected readonly picked = signal<string | null>(null);
  protected readonly project = computed(() =>
    chosenProject(this.projects(), this.picked(), this.context.selectedId()),
  );

  protected readonly record = signal<MonthRecord | null>(null);
  protected readonly loading = signal(false);
  protected readonly downloading = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly version = signal(0); // +1 loads again

  protected readonly cards = computed<readonly CountCard[]>(() => {
    const r = this.record();
    return [
      { label: 'Man-days', value: r ? this.all(r).people : null, icon: 'groups' },
      { label: 'Pivot', value: r?.own.people ?? null, icon: 'engineering' },
      { label: 'Suppliers', value: r?.supplier.people ?? null, icon: 'group_add' },
    ];
  });

  /** What someone still has to look at, in words. */
  protected readonly open = computed<readonly string[]>(() => {
    const o = this.record()?.open;
    if (!o) return [];
    const n = (count: number, one: string, many: string) =>
      count === 0 ? [] : [`${count.toLocaleString('en')} ${count === 1 ? one : many}`];
    return [
      ...n(
        o.differences,
        "worker differs from the supplier's timesheet. Settle it under Timesheets first.",
        "workers differ from the suppliers' timesheets. Settle them under Timesheets first.",
      ),
      ...(o.no_timesheet.length ? [`No timesheet from ${o.no_timesheet.join(', ')}.`] : []),
      ...n(
        o.teams_sent,
        'team of a day waits for the engineer.',
        'teams of a day wait for the engineer.',
      ),
      ...n(
        o.teams_returned,
        'team of a day was sent back to the foreman.',
        'teams of a day were sent back to the foreman.',
      ),
      ...n(
        o.teams_not_sent,
        'team of a day was never sent to the engineer.',
        'teams of a day were never sent to the engineer.',
      ),
      ...n(
        o.no_hours,
        'man-day has no hours, because the out punch is missing.',
        'man-days have no hours, because the out punch is missing.',
      ),
      ...n(o.no_team, 'man-day is in no team.', 'man-days are in no team.'),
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

    effect((onCleanup) => {
      const project = this.project();
      const month = this.month();
      this.version();
      if (!project) return;
      untracked(() => {
        this.loading.set(true);
        this.error.set(null);
        this.record.set(null);
      });
      const sub = this.gateway
        .record(project, month)
        .pipe(finalize(() => this.loading.set(false)))
        .subscribe({
          next: (r) => this.record.set(r),
          error: (err: unknown) =>
            this.error.set(apiErrorMessage(err, 'Could not load the month.')),
        });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected all(x: OwnAndSupplier) {
    return addSums([x.own, x.supplier]);
  }

  protected columns(x: OwnAndSupplier) {
    return [
      { name: 'Pivot', sum: x.own },
      { name: 'Suppliers', sum: x.supplier },
      { name: 'Total', sum: this.all(x) },
    ];
  }

  protected confirm(r: MonthRecord): void {
    const project = this.project();
    if (!project) return;
    const month = this.month();
    const seen = this.all(r);
    const open = this.open();
    askReason(this.dialog, {
      title: `Confirm ${monthName(month)}?`,
      about: [
        `${seen.people.toLocaleString('en')} man-days and ${hoursText(seen.minutes)}. Your name and the time are saved, and nobody can change the teams, corrections or timesheets of the month after that.`,
        ...(open.length ? ['Still open:', ...open] : []),
      ],
      label: open.length ? 'Why can it be confirmed anyway?' : null,
      button: 'Confirm',
      save: (note) => this.gateway.confirm(project, month, seen, note || null),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.done(`${monthName(month)} confirmed.`));
  }

  protected reopen(): void {
    const project = this.project();
    if (!project) return;
    const month = this.month();
    askReason(this.dialog, {
      title: `Open ${monthName(month)} again?`,
      about: [
        'The month can be changed again, and there is no final report until it is confirmed again.',
      ],
      label: 'Reason',
      button: 'Open again',
      save: (reason) => this.gateway.reopen(project, month, reason),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.done(`${monthName(month)} is open again.`));
  }

  protected download(): void {
    const project = this.project();
    if (!project) return;
    const month = this.month();
    const code = this.projects().find((p) => p.id === project)?.code ?? 'project';
    this.downloading.set(true);
    this.gateway
      .excel(project, month)
      .pipe(
        finalize(() => this.downloading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (blob) => saveBlob(blob, `monthly-manpower-${code.toLowerCase()}-${month}.xlsx`),
        error: (err: unknown) =>
          this.toast.error(apiErrorMessage(err, 'Could not make the Excel file.')),
      });
  }

  private done(message: string): void {
    this.toast.success(message);
    this.version.update((v) => v + 1);
  }
}
