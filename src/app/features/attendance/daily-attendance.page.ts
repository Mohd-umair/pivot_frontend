import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, filter, map } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { ProjectContextService } from '../../core/project/project-context.service';
import { DateInput } from '../../shared/forms/date-input';
import { FieldError } from '../../shared/forms/field-error';
import { apiErrorMessage } from '../../shared/http/api-error';
import { CountCard, CountCards } from '../../shared/ui/count-cards';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { businessToday, displayDateTime, displayTime } from '../../shared/util/dates';
import { projectLabel, projectShort } from '../../shared/util/project-label';
import { AttendanceGateway } from './attendance.gateway';
import {
  DailyAttendancePage as Answer,
  DailyAttendanceQuery,
  WorkDayRow,
  workedHours,
} from './attendance.models';

/**
 * Daily attendance (/attendance/daily, manpower.view): who worked on a day,
 * with in, out and hours from the punch machines. A missing time comes from the
 * timekeeper's record in the ERP, and the ERP out counts when it is
 * far from the last punch. View only.
 */
@Component({
  selector: 'app-daily-attendance-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTooltipModule,
    CountCards,
    DateInput,
    FieldError,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header title="Daily attendance" [subtitle]="subtitle()" />

    <div class="register-filters">
      <div class="register-filters__group">
        <mat-form-field class="register-date" subscriptSizing="dynamic">
          <mat-label>Date</mat-label>
          <input
            matInput
            type="date"
            [formControl]="dateBox"
            [min]="answer()?.first_day ?? null"
            [max]="today"
          />
          <mat-error appFieldError="Choose a day" />
        </mat-form-field>
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>People</mat-label>
          <mat-select [value]="who()" (valueChange)="who.set($event)">
            <mat-option [value]="null">Everyone</mat-option>
            <mat-option value="labour">Labour</mat-option>
            <mat-option value="staff">Staff</mat-option>
            <mat-option value="supplier">Supplier workers</mat-option>
            <mat-option value="unknown">Not in the employee list</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Show</mat-label>
          <mat-select [value]="show()" (valueChange)="show.set($event)">
            <mat-option [value]="null">All</mat-option>
            <mat-option value="incomplete">Missing out punch</mat-option>
            <mat-option value="erp">Filled from ERP</mat-option>
            <mat-option value="out_differs">Different out in ERP</mat-option>
            <mat-option value="corrected">Entered by hand</mat-option>
            <mat-option value="night">Night shift</mat-option>
          </mat-select>
        </mat-form-field>
      </div>
      <mat-form-field class="register-search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Search name or employee no</mat-label>
        <input
          matInput
          maxlength="100"
          [value]="searchText()"
          (input)="searchText.set($any($event.target).value)"
        />
      </mat-form-field>
    </div>

    @if (error() ?? answer()?.sync?.failed_message; as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <app-count-cards [cards]="cards()" />

    @if (answer()?.sync?.last_success_at; as at) {
      <p class="read">
        The app last read the punch machines on {{ dateTime(at) }}. Later punches are not counted
        yet.
        @if (answer()?.sync?.erp_failed) {
          The ERP could not be read, so missing times are not filled. The app tries again on the
          next update.
        }
      </p>
    }

    <section class="panel panel--flush">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading attendance" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">
          {{
            answer()?.sync?.last_success_at
              ? 'Nobody matches on this day.'
              : 'No punches have been brought in yet.'
          }}
        </p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Daily attendance
            </caption>
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Trade / position</th>
                <th scope="col">Project</th>
                <th scope="col">Shift</th>
                <th scope="col">In</th>
                <th scope="col">Out</th>
                <th scope="col">Hours</th>
                <th scope="col">Machine</th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.id) {
                <tr>
                  <td class="wrap name">
                    @if (r.employee; as e) {
                      @if (e.can_open) {
                        <a class="row-link" [routerLink]="['/employees', e.id]">{{
                          e.full_name
                        }}</a>
                      } @else {
                        {{ e.full_name }}
                      }
                    } @else if (r.supplier_worker; as s) {
                      {{ s.name }}
                      <div class="muted small">Supplier: {{ s.supplier }}</div>
                    } @else {
                      <span class="muted">Not in the employee list</span>
                    }
                    <div class="mono muted small">{{ r.punch_no }}</div>
                    @if (!r.employee && !r.supplier_worker && canAdd(r)) {
                      <a
                        class="row-link small"
                        routerLink="/manpower/supplier-workers"
                        [queryParams]="{ add: r.punch_no, project: r.project?.id }"
                        >Add supplier worker</a
                      >
                    }
                  </td>
                  <td class="wrap">
                    {{ r.employee?.position ?? r.supplier_worker?.trade ?? '—' }}
                  </td>
                  <td class="wrap">
                    @if (r.project; as p) {
                      <span [matTooltip]="p.name">{{ short(p) }}</span>
                    } @else {
                      <span class="muted">Not known</span>
                    }
                    @if (r.own_project; as own) {
                      <div class="muted small">Own project: {{ short(own) }}</div>
                    }
                  </td>
                  <td>
                    <app-pill [tone]="r.shift === 'night' ? 'info' : 'neutral'">{{
                      r.shift === 'night' ? 'Night' : 'Day'
                    }}</app-pill>
                  </td>
                  <td class="nowrap">
                    {{ time(r.in_at) }}
                    @if (r.from_erp === 'in') {
                      <div class="muted small">From ERP</div>
                    }
                  </td>
                  <td class="nowrap">
                    @if (r.out_at; as out) {
                      {{ time(out) }}
                      @if (nextDay(r)) {
                        <div class="muted small">next day</div>
                      }
                      @if (r.from_erp === 'out') {
                        <div class="muted small">From ERP</div>
                      }
                    } @else if (r.waiting_for_erp) {
                      <app-pill tone="neutral">Waiting for ERP</app-pill>
                    } @else if (r.incomplete) {
                      <app-pill tone="warning">Missing</app-pill>
                    } @else {
                      <span class="muted">Still in</span>
                    }
                    @if (r.other_out; as other) {
                      <div class="small differs">
                        {{ other.from === 'erp' ? 'ERP' : 'Last punch' }}: {{ time(other.out_at) }}
                      </div>
                    }
                  </td>
                  <td class="nowrap">
                    {{ hours(r.minutes) }}
                    @if (r.correction; as c) {
                      <div class="muted small by-hand">
                        Entered by hand: {{ c.reason }} ({{ c.by }})
                      </div>
                    }
                    @if (r.other_out; as other) {
                      <div class="small differs">
                        {{ other.from === 'erp' ? 'ERP' : 'By punch' }}: {{ hours(other.minutes) }}
                      </div>
                    }
                  </td>
                  <td class="wrap site small">
                    {{ r.in_device ?? '—' }}
                    @if (r.out_device && r.out_device !== r.in_device) {
                      <div class="muted">Out: {{ r.out_device }}</div>
                    }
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
          aria-label="Pages of daily attendance"
        />
      }
    </section>
  `,
  styleUrls: ['../admin/admin.scss', '../hse/ui/register.scss', './attendance-table.scss'],
  styles: `
    .read {
      margin: 0 0 12px;
      font-size: 13px;
      color: var(--mat-sys-on-surface-variant);
    }
    .by-hand {
      max-width: 220px;
      white-space: normal;
    }
    .differs {
      font-weight: 600;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class DailyAttendancePage {
  private readonly gateway = inject(AttendanceGateway);
  private readonly auth = inject(AuthService);
  private readonly projectContext = inject(ProjectContextService);

  protected readonly dateTime = displayDateTime;
  protected readonly time = displayTime;
  protected readonly short = projectShort;
  protected readonly hours = workedHours;
  protected readonly today = businessToday();

  protected readonly dateBox = new FormControl(this.today, { nonNullable: true });
  // An empty or half-typed date keeps the last good day on screen.
  private readonly date = toSignal(
    this.dateBox.valueChanges.pipe(
      debounceTime(300),
      map(() => this.dateBox.value),
      filter((v) => v !== '' && this.dateBox.valid),
      distinctUntilChanged(),
    ),
    { initialValue: this.today },
  );
  protected readonly who = signal<DailyAttendanceQuery['who']>(null);
  protected readonly show = signal<DailyAttendanceQuery['show']>(null);
  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(50);

  protected readonly answer = signal<Answer | null>(null);
  protected readonly rows = computed<readonly WorkDayRow[]>(() => this.answer()?.data ?? []);
  protected readonly total = computed(() => this.answer()?.meta.total ?? 0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly cards = computed<readonly CountCard[]>(() => {
    const t = this.answer()?.totals;
    return [
      { label: 'Present', value: t?.present ?? null, icon: 'groups' },
      { label: 'Labour', value: t?.labour ?? null, icon: 'engineering' },
      { label: 'Staff', value: t?.staff ?? null, icon: 'badge' },
      { label: 'Supplier workers', value: t?.supplier ?? null, icon: 'group_add' },
      { label: 'Night shift', value: t?.night ?? null, icon: 'dark_mode' },
      { label: 'Not in the list', value: t?.unknown ?? null, icon: 'person_search', tone: 'due' },
      {
        label: 'Missing out punch',
        value: t?.incomplete ?? null,
        icon: 'running_with_errors',
        tone: 'due',
      },
      {
        label: 'Different out in ERP',
        value: t?.out_differs ?? null,
        icon: 'compare_arrows',
        tone: 'due',
      },
    ];
  });

  private readonly query = computed<DailyAttendanceQuery>(() => ({
    date: this.date(),
    project: this.projectContext.selectedId(),
    who: this.who(),
    show: this.show(),
    search: this.search(),
  }));

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `Who worked, from the punch machines · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  constructor() {
    // A new filter starts again at page 1.
    effect(() => {
      this.query();
      untracked(() => this.page.set(0));
    });

    effect((onCleanup) => {
      const query = this.query();
      const page = this.page() + 1;
      const perPage = this.perPage();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.daily(query, page, perPage).subscribe({
        next: (a) => {
          this.answer.set(a);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the attendance.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected canAdd(r: WorkDayRow): boolean {
    return this.auth.can('manpower.supplier-workers.add', r.project?.id);
  }

  protected nextDay(r: WorkDayRow): boolean {
    return r.out_at !== null && businessToday(new Date(r.out_at)) > r.work_date;
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }
}
