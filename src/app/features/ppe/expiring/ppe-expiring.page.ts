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
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { saveBlob } from '../../../shared/files/file-viewer';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { CountCard, CountCards } from '../../../shared/ui/count-cards';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill } from '../../../shared/ui/pill';
import { displayDate } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { HseGateway } from '../../hse/hse.gateway';
import { EMPTY_HSE_OPTIONS } from '../../hse/hse.models';
import { PpeGateway } from '../ppe.gateway';
import { PpeExpiringLine, PpeExpiringQuery, PpeExpiringTotals } from '../ppe.models';

/** "Expires within" choices; the app's due-soon window is added when it is another number. */
const DAY_CHOICES = [7, 15, 30, 60, 90] as const;

/**
 * Expiring PPE (/ppe/expiring, ppe.reports.view): PPE workers hold that
 * has expired or expires soon, the latest given first, by the worker's current
 * project. The same rows as the daily PPE alert, all of them, with filters,
 * Excel, and Give PPE (opens Issue PPE with the worker chosen).
 */
@Component({
  selector: 'app-ppe-expiring-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    MatTooltipModule,
    CountCards,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header title="Expiring PPE" [subtitle]="subtitle()">
      @if (canExport()) {
        <button
          mat-flat-button
          type="button"
          [disabled]="downloading() || total() === 0"
          (click)="download()"
        >
          <mat-icon>download</mat-icon>
          {{ downloading() ? 'Preparing…' : 'Download Excel' }}
        </button>
      }
    </app-page-header>

    <app-count-cards [cards]="cards()" />

    <div class="register-filters">
      <div class="register-filters__group register-filters__group--wrap">
        <mat-form-field class="register-select register-select--small" subscriptSizing="dynamic">
          <mat-label>Expires within</mat-label>
          <mat-select [value]="days()" (valueChange)="days.set($event)">
            @for (d of dayChoices(); track d) {
              <mat-option [value]="d">{{ d }} days</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-select register-select--small" subscriptSizing="dynamic">
          <mat-label>Show</mat-label>
          <mat-select [value]="status()" (valueChange)="status.set($event)">
            <mat-option [value]="null">Expired and due soon</mat-option>
            <mat-option value="expired">Expired only</mat-option>
            <mat-option value="due_soon">Due soon only</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Item</mat-label>
          <mat-select [value]="item()" (valueChange)="item.set($event)">
            <mat-option [value]="null">All items</mat-option>
            @for (i of options().ppe_items; track i.id) {
              <mat-option [value]="i.id">{{ i.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        @if (filtered()) {
          <button mat-button type="button" (click)="clear()">
            <mat-icon>filter_alt_off</mat-icon>
            Clear filters
          </button>
        }
      </div>
      <mat-form-field class="register-search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Search name or employee no</mat-label>
        <input
          matInput
          [value]="searchText()"
          (input)="searchText.set($any($event.target).value)"
          maxlength="100"
        />
      </mat-form-field>
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section class="panel panel--flush">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading expiring PPE" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">Nothing has expired or is due in this window. All good.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Expiring PPE
            </caption>
            <thead>
              <tr>
                <th scope="col">Worker</th>
                <th scope="col">Trade / position</th>
                <th scope="col">Project</th>
                <th scope="col">PPE</th>
                <th scope="col">Given</th>
                <th scope="col">Valid until</th>
                <th scope="col">Status</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (l of rows(); track $index) {
                <tr>
                  <td>
                    @if (l.employee; as e) {
                      <a
                        class="row-link"
                        [routerLink]="['/employees', e.id]"
                        [queryParams]="{ section: 'ppe' }"
                        >{{ e.full_name }}</a
                      >
                      <div class="mono muted">{{ e.employee_no }}</div>
                    }
                  </td>
                  <td class="wrap">{{ l.employee?.position ?? '—' }}</td>
                  <td>
                    @if (l.project; as p) {
                      <span [matTooltip]="p.name">{{ p.code }}</span>
                    } @else {
                      —
                    }
                  </td>
                  <td class="wrap">
                    {{ l.item?.name ?? '—' }}
                    @if (l.variant && l.variant !== 'Standard') {
                      <span class="muted">· {{ l.variant }}</span>
                    }
                    @if (l.size && !l.variant?.includes(l.size)) {
                      <span class="muted">· {{ l.size }}</span>
                    }
                  </td>
                  <td class="nowrap">{{ date(l.issued_on) }}</td>
                  <td class="nowrap">{{ date(l.expires_on) }}</td>
                  <td>
                    <app-pill [tone]="l.status === 'expired' ? 'danger' : 'warning'">{{
                      statusText(l)
                    }}</app-pill>
                  </td>
                  <td class="actions">
                    @if (l.employee && canGive(l)) {
                      <a
                        mat-stroked-button
                        [routerLink]="['/ppe/issue']"
                        [queryParams]="{ employee: l.employee.id }"
                        >Give PPE</a
                      >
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
          aria-label="Expiring PPE pages"
        />
      }
    </section>
  `,
  styleUrls: ['../../admin/admin.scss', '../../hse/ui/register.scss'],
  styles: `
    .register-filters__group--wrap {
      flex: 1 1 auto;
      flex-wrap: wrap;
    }
    .register-select--small {
      width: 190px;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
    div.muted {
      font-size: 12px;
    }
    .data-table td.wrap {
      min-width: 100px;
      max-width: 240px;
    }
    .data-table td.actions {
      text-align: right;
      white-space: nowrap;
    }
  `,
})
export class PpeExpiringPage {
  private readonly gateway = inject(PpeGateway);
  private readonly auth = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly projectContext = inject(ProjectContextService);
  /** The file holds the projects where the user may export: the picked one, or any. */
  protected readonly canExport = computed(() =>
    this.auth.can('ppe.reports.export', this.projectContext.selectedId()),
  );

  protected readonly date = displayDate;
  protected readonly options = toSignal(
    inject(HseGateway)
      .options()
      .pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );

  /** The app's due-soon window (Settings), learnt from the first answer. */
  private readonly defaultDays = signal<number | null>(null);
  protected readonly days = signal<number | null>(null);
  /** ?status= from the dashboard's Expiring PPE card. */
  protected readonly status = signal<PpeExpiringQuery['status']>(
    statusParam(inject(ActivatedRoute).snapshot.queryParamMap.get('status')),
  );
  protected readonly item = signal<string | null>(null);
  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(50);

  protected readonly rows = signal<readonly PpeExpiringLine[]>([]);
  protected readonly total = signal(0);
  protected readonly totals = signal<PpeExpiringTotals | null>(null);
  protected readonly cards = computed<CountCard[]>(() => {
    const t = this.totals();
    return [
      { label: 'Expired', value: t?.expired ?? null, icon: 'error', tone: 'overdue' },
      { label: 'Due soon', value: t?.due_soon ?? null, icon: 'schedule', tone: 'due' },
    ];
  });
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly downloading = signal(false);

  protected readonly dayChoices = computed(() => {
    const def = this.defaultDays();
    const all = new Set<number>(DAY_CHOICES);
    if (def !== null) all.add(def);
    return [...all].sort((a, b) => a - b);
  });

  private readonly query = computed<PpeExpiringQuery>(() => ({
    project: this.projectContext.selectedId(),
    item: this.item(),
    status: this.status(),
    days: this.days(),
    search: this.search(),
  }));

  protected readonly filtered = computed(
    () =>
      this.item() !== null ||
      this.status() !== null ||
      this.days() !== this.defaultDays() ||
      this.searchText() !== '',
  );

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `PPE that has expired or is due soon · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  constructor() {
    effect((onCleanup) => {
      const query = this.query();
      const page = this.page() + 1;
      const perPage = this.perPage();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.expiring(query, page, perPage).subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.total.set(r.meta.total);
          this.totals.set(r.totals);
          if (this.defaultDays() === null && query.days === null) {
            this.defaultDays.set(r.meta.days);
            this.days.set(r.meta.days);
          }
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load expiring PPE.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    // A new filter starts again at page 1.
    effect(() => {
      this.query();
      untracked(() => this.page.set(0));
    });
  }

  protected statusText(l: PpeExpiringLine): string {
    if (l.days_left < 0) {
      const ago = -l.days_left;
      return `Expired ${ago} ${ago === 1 ? 'day' : 'days'} ago`;
    }
    if (l.days_left === 0) return 'Expires today';
    return `Due in ${l.days_left} ${l.days_left === 1 ? 'day' : 'days'}`;
  }

  /** Give PPE on the worker's project: ppe.given.add. */
  protected canGive(l: PpeExpiringLine): boolean {
    return this.auth.can('ppe.given.add', l.project?.id ?? null);
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  protected clear(): void {
    this.item.set(null);
    this.status.set(null);
    this.days.set(this.defaultDays());
    this.searchText.set('');
  }

  protected download(): void {
    if (this.downloading()) return;
    this.downloading.set(true);
    this.gateway.downloadExpiring(this.query()).subscribe({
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

function statusParam(value: string | null): PpeExpiringQuery['status'] {
  return value === 'expired' || value === 'due_soon' ? value : null;
}
