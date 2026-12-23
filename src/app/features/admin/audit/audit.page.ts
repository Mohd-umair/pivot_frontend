import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { Observable, catchError, debounceTime, map, of, switchMap, tap } from 'rxjs';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { CountCard, CountCards } from '../../../shared/ui/count-cards';
import { PageHeader } from '../../../shared/ui/page-header';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { businessToday, displayDateTime } from '../../../shared/util/dates';
import { AuditGateway } from '../settings/settings.gateways';
import { AccessEntry, ActivityEntry, AuditOptions, AuditQuery } from '../settings/settings.models';

type Source = 'activity' | 'access';

const NO_OPTIONS: AuditOptions = { logs: [], events: [], actions: [], users: [] };

/** Readable names for activity_log areas (log_name). Unknown names show as they are. */
const AREA_LABELS: Record<string, string> = {
  access: 'Users & roles',
  employees: 'Employees (HR)',
  hse: 'HSE',
  medical: 'Medical',
  lookups: 'Lookups',
  settings: 'Settings',
  security: 'Sign-in & security',
  alerts: 'Alert emails',
  imports: 'Imports',
};

/** A logged value as text: dates stay dates, objects become key: value, snake_case words get spaces. */
export function auditValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string' && /^[a-z]+(_[a-z]+)+$/.test(value))
    return value.replace(/_/g, ' ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(auditValue).join(', ');
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${auditValue(v)}`)
      .join('; ');
  }
  return String(value);
}

/**
 * Admin > Audit log (audit.view): every change (activity_log) and every
 * sensitive view, QR scan, export and file download (sensitive_access_logs).
 * Medical changes list the changed fields only; their values are not shown.
 */
@Component({
  selector: 'app-audit-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    RouterLink,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTooltipModule,
    CountCards,
    PageHeader,
    SelectSearch,
  ],
  template: `
    <app-page-header
      title="Audit log"
      subtitle="Who changed what, and who looked at, scanned, exported or opened sensitive data."
    />

    <app-count-cards [cards]="cards()" />

    <div class="register-filters">
      <div class="register-filters__group">
        <mat-button-toggle-group
          hideSingleSelectionIndicator
          aria-label="Audit source"
          [value]="source()"
          (change)="setSource($event.value)"
        >
          <mat-button-toggle value="activity">
            <mat-icon aria-hidden="true">edit_note</mat-icon> Changes
          </mat-button-toggle>
          <mat-button-toggle value="access">
            <mat-icon aria-hidden="true">visibility</mat-icon> Sensitive access
          </mat-button-toggle>
        </mat-button-toggle-group>

        @if (source() === 'activity') {
          <mat-form-field class="register-select" subscriptSizing="dynamic">
            <mat-label>Area</mat-label>
            <mat-select [value]="log()" (valueChange)="set(log, $event)">
              <mat-option [value]="null">All areas</mat-option>
              @for (l of options().logs; track l) {
                <mat-option [value]="l">{{ area(l) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field class="register-select" subscriptSizing="dynamic">
            <mat-label>Action</mat-label>
            <mat-select [value]="event()" (valueChange)="set(event, $event)">
              <mat-option [value]="null">All actions</mat-option>
              @for (e of options().events; track e) {
                <mat-option [value]="e">{{ words(e) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        } @else {
          <mat-form-field class="register-select" subscriptSizing="dynamic">
            <mat-label>Action</mat-label>
            <mat-select [value]="action()" (valueChange)="set(action, $event)">
              <mat-option [value]="null">All actions</mat-option>
              @for (a of options().actions; track a.value) {
                <mat-option [value]="a.value">{{ a.label }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }

        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>User</mat-label>
          <mat-select [value]="user()" (valueChange)="set(user, $event)">
            <mat-option [value]="null">Everyone</mat-option>
            @for (u of options().users; track u.id) {
              <mat-option [value]="u.id">{{ u.name }} ({{ u.email }})</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-date" subscriptSizing="dynamic">
          <mat-label>From</mat-label>
          <input
            matInput
            type="date"
            [max]="to() || today"
            [value]="from()"
            (change)="set(from, $any($event.target).value || null)"
          />
        </mat-form-field>
        <mat-form-field class="register-date" subscriptSizing="dynamic">
          <mat-label>To</mat-label>
          <input
            matInput
            type="date"
            [min]="from()"
            [value]="to()"
            (change)="set(to, $any($event.target).value || null)"
          />
        </mat-form-field>
      </div>
      @if (source() === 'access') {
        <mat-form-field class="register-search" subscriptSizing="dynamic">
          <mat-icon matPrefix aria-hidden="true">search</mat-icon>
          <mat-label>Employee name or number</mat-label>
          <input
            matInput
            maxlength="100"
            [value]="search()"
            (input)="set(search, $any($event.target).value)"
          />
        </mat-form-field>
      }
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section
      class="panel panel--flush"
      [attr.aria-label]="source() === 'activity' ? 'Changes' : 'Sensitive access'"
    >
      <div style="min-height: 4px">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading the audit log" />
        }
      </div>

      @if (!loading() && total() === 0) {
        <p class="empty">Nothing recorded for these filters.</p>
      } @else if (source() === 'activity') {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Changes
            </caption>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">Area</th>
                <th scope="col">Record</th>
                <th scope="col">What changed</th>
              </tr>
            </thead>
            <tbody>
              @for (a of activity(); track $index) {
                <tr>
                  <td class="nowrap">{{ when(a.at) }}</td>
                  <td>{{ a.by?.name ?? 'System' }}</td>
                  <td>
                    <div>{{ area(a.log) }}</div>
                    <div class="muted">{{ words(a.event ?? a.description) }}</div>
                  </td>
                  <td>
                    @if (a.subject; as s) {
                      <div class="muted">{{ s.type }}</div>
                      @if (s.employee_id) {
                        <a class="row-link" [routerLink]="['/employees', s.employee_id]">{{
                          s.label
                        }}</a>
                      } @else {
                        {{ s.label || '—' }}
                      }
                    } @else {
                      <span class="muted">{{ a.description }}</span>
                    }
                  </td>
                  <td class="changes">
                    @if (a.values_hidden) {
                      <div class="hidden-note">
                        <mat-icon aria-hidden="true">lock</mat-icon>
                        Medical values are not shown here.
                      </div>
                    }
                    @for (c of a.changes; track c.field) {
                      <div>
                        <span class="field">{{ words(c.field) }}</span>
                        @if (!a.values_hidden) {
                          @if (a.event !== 'created') {
                            <span class="old">{{ value(c.old) }}</span> →
                          }
                          <span>{{ value(c.new) }}</span>
                        }
                      </div>
                    }
                    @for (d of details(a); track d.key) {
                      <div>
                        <span class="field">{{ words(d.key) }}</span> {{ d.value }}
                      </div>
                    }
                    @if (
                      a.event === 'updated' &&
                      !a.values_hidden &&
                      a.changes.length === 0 &&
                      details(a).length === 0
                    ) {
                      <span class="muted">Protected fields only (not logged in plain text)</span>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Sensitive access
            </caption>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">Action</th>
                <th scope="col">Employee</th>
                <th scope="col">Details</th>
                <th scope="col">From</th>
              </tr>
            </thead>
            <tbody>
              @for (r of access(); track $index) {
                <tr>
                  <td class="nowrap">{{ when(r.at) }}</td>
                  <td>{{ r.user?.name ?? 'Not signed in' }}</td>
                  <td>{{ r.action_label }}</td>
                  <td>
                    @if (r.employee; as e) {
                      <a class="row-link" [routerLink]="['/employees', e.id]"
                        >{{ e.employee_no }} · {{ e.full_name }}</a
                      >
                    } @else {
                      <span class="muted">—</span>
                    }
                  </td>
                  <td class="changes">
                    @for (d of contextOf(r); track d.key) {
                      <div>
                        <span class="field">{{ words(d.key) }}</span> {{ d.value }}
                      </div>
                    }
                  </td>
                  <td>
                    <span class="mono" [matTooltip]="r.user_agent ?? ''">{{
                      r.ip_address ?? '—'
                    }}</span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (total() !== null) {
        <mat-paginator
          [length]="total()"
          [pageIndex]="page()"
          [pageSize]="perPage()"
          [pageSizeOptions]="[25, 50, 100]"
          (page)="onPage($event)"
          aria-label="Audit log pages"
        />
      }
    </section>
    @if (total(); as n) {
      <p class="muted count">{{ n | number }} entries</p>
    }
  `,
  styleUrls: ['../admin.scss', '../../hse/ui/register.scss'],
  styles: `
    .nowrap {
      white-space: nowrap;
    }
    .changes {
      font-size: 13px;
      line-height: 1.5;
      max-width: 48ch;
      overflow-wrap: anywhere;
    }
    .field {
      font-weight: 500;
      margin-right: 4px;
    }
    .old {
      color: var(--mat-sys-on-surface-variant);
      text-decoration: line-through;
    }
    .hidden-note {
      display: flex;
      align-items: center;
      gap: 4px;
      color: var(--mat-sys-on-surface-variant);
    }
    .hidden-note mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
    .count {
      margin: 8px 0 0;
      font-size: 13px;
    }
    mat-button-toggle-group mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
      vertical-align: -4px;
    }
  `,
})
export class AuditPage {
  private readonly gateway = inject(AuditGateway);

  protected readonly today = businessToday();
  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(NO_OPTIONS))),
    { initialValue: NO_OPTIONS },
  );

  protected readonly source = signal<Source>('activity');
  protected readonly log = signal<string | null>(null);
  protected readonly event = signal<string | null>(null);
  protected readonly action = signal<string | null>(null);
  protected readonly user = signal<string | null>(null);
  protected readonly search = signal('');
  protected readonly from = signal<string | null>(null);
  protected readonly to = signal<string | null>(null);
  protected readonly page = signal(0);
  protected readonly perPage = signal(25);

  protected readonly activity = signal<readonly ActivityEntry[]>([]);
  protected readonly access = signal<readonly AccessEntry[]>([]);
  protected readonly total = signal<number | null>(null);
  protected readonly cards = computed<CountCard[]>(() => [
    { label: 'Entries', value: this.total(), icon: 'history' },
  ]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  private readonly query = computed<AuditQuery & { source: Source }>(() => ({
    source: this.source(),
    page: this.page() + 1,
    per_page: this.perPage(),
    user: this.user(),
    from: this.from(),
    to: this.to(),
    ...(this.source() === 'activity'
      ? { log: this.log(), event: this.event() }
      : { action: this.action(), search: this.search().trim() }),
  }));

  constructor() {
    toObservable(this.query)
      .pipe(
        debounceTime(250),
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(({ source, ...q }) =>
          this.fetch(source, q).pipe(
            catchError((err: unknown) => {
              this.error.set(apiErrorMessage(err, 'Could not load the audit log.'));
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((total) => {
        this.loading.set(false);
        if (total !== null) this.total.set(total);
      });
  }

  /** Loads one page into its table; emits the total. */
  private fetch(source: Source, query: AuditQuery): Observable<number> {
    return source === 'activity'
      ? this.gateway.activity(query).pipe(
          map((p) => {
            this.activity.set(p.data);
            return p.meta.total;
          }),
        )
      : this.gateway.access(query).pipe(
          map((p) => {
            this.access.set(p.data);
            return p.meta.total;
          }),
        );
  }

  protected setSource(source: Source): void {
    this.source.set(source);
    this.page.set(0);
    this.total.set(null);
  }

  /** Any filter change starts again on the first page. */
  protected set<T>(target: { set(value: T): void }, value: T): void {
    target.set(value);
    this.page.set(0);
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  protected area(log: string | null): string {
    return log ? (AREA_LABELS[log] ?? this.words(log)) : '—';
  }

  protected words(text: string | null): string {
    if (!text) return '';
    const spaced = text.replace(/[_.]/g, ' ');
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
  }

  protected when(at: string | null): string {
    return displayDateTime(at);
  }

  protected value(v: unknown): string {
    return auditValue(v);
  }

  protected details(a: ActivityEntry): { key: string; value: string }[] {
    return Object.entries(a.details).map(([key, v]) => ({ key, value: auditValue(v) }));
  }

  protected contextOf(r: AccessEntry): { key: string; value: string }[] {
    return Object.entries(r.context).map(([key, v]) => ({ key, value: auditValue(v) }));
  }
}
