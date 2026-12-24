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
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of } from 'rxjs';

import { ProjectContextService } from '../../../core/project/project-context.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { PageHeader } from '../../../shared/ui/page-header';
import { StatusPill } from '../../../shared/ui/status-pill';
import { displayDate } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { HseGateway } from '../hse.gateway';
import { Certificate, CertificateStatusFilter, EMPTY_HSE_OPTIONS, ListMeta } from '../hse.models';
import { COMPLIANCE_FILTERS, StatusFilter, StatusFilterOption } from '../ui/status-filter';

const FILTERS: readonly Omit<StatusFilterOption, 'count'>[] = [
  ...COMPLIANCE_FILTERS.filter((f) => f.value !== 'missing'),
  { value: 'no_expiry', label: 'No expiry', icon: 'all_inclusive', tone: 'neutral' },
];
const VALUES = ['valid', 'due_soon', 'overdue', 'no_expiry'] as const;

/** Certificate expiry register: the current certificate of each type per worker. */
@Component({
  selector: 'app-certificates-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatSelectModule,
    SelectSearch,
    MatTooltipModule,
    PageHeader,
    StatusFilter,
    StatusPill,
  ],
  template: `
    <app-page-header title="Certificates" [subtitle]="subtitle()" />

    <div class="register-filters">
      <app-status-filter
        label="Certificate status"
        [options]="filters()"
        [value]="status()"
        (valueChange)="status.set($event)"
      />
      <div class="register-filters__group">
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Certificate type</mat-label>
          <mat-select [value]="type()" (valueChange)="type.set($event)">
            <mat-option [value]="null">All types</mat-option>
            @for (t of options().certificate_types; track t.id) {
              <mat-option [value]="t.id">{{ t.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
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
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }

    <section class="panel panel--flush">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading certificates" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">No certificates match these filters.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Certificates
            </caption>
            <thead>
              <tr>
                <th scope="col">Employee no</th>
                <th scope="col">Name</th>
                <th scope="col">Project</th>
                <th scope="col">Certificate</th>
                <th scope="col">Number</th>
                <th scope="col">Issued</th>
                <th scope="col">Expires</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              @for (c of rows(); track c.id) {
                <tr>
                  <td class="mono">{{ c.employee?.employee_no }}</td>
                  <td>
                    @if (c.employee; as e) {
                      <a
                        class="row-link"
                        [routerLink]="['/employees', e.id]"
                        [queryParams]="{ section: 'training' }"
                        >{{ e.full_name }}</a
                      >
                    }
                  </td>
                  <td>
                    @if (c.employee?.project; as p) {
                      <span [matTooltip]="p.name">{{ p.code }}</span>
                    } @else {
                      —
                    }
                  </td>
                  <td>{{ c.certificate_type.name }}</td>
                  <td class="mono">{{ c.certificate_no ?? '—' }}</td>
                  <td class="nowrap">{{ date(c.issued_on) || '—' }}</td>
                  <td class="nowrap">{{ date(c.expires_on) || 'Never' }}</td>
                  <td>
                    @if (c.status; as s) {
                      <app-status-pill [status]="s" />
                    } @else {
                      <span class="tag"
                        ><mat-icon aria-hidden="true">all_inclusive</mat-icon>No expiry</span
                      >
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
      @if (meta(); as m) {
        <mat-paginator
          [length]="m.total"
          [pageIndex]="page()"
          [pageSize]="perPage()"
          [pageSizeOptions]="[25, 50, 100]"
          (page)="onPage($event)"
          aria-label="Certificate pages"
        />
      }
    </section>
  `,
  styleUrls: ['../../admin/admin.scss', '../ui/register.scss'],
})
export class CertificatesPage {
  private readonly gateway = inject(HseGateway);
  protected readonly projectContext = inject(ProjectContextService);

  protected readonly date = displayDate;
  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );

  protected readonly status = signal<string | null>(
    readStatus(inject(ActivatedRoute).snapshot.queryParamMap.get('status')),
  );
  protected readonly type = signal<string | null>(null);
  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(25);

  protected readonly rows = signal<readonly Certificate[]>([]);
  protected readonly meta = signal<ListMeta<CertificateStatusFilter> | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `Current certificate of each type per worker · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  protected readonly filters = computed<StatusFilterOption[]>(() => {
    const counts = this.meta()?.counts;
    return FILTERS.map((f) => ({
      ...f,
      count: counts
        ? f.value === null
          ? VALUES.reduce((sum, s) => sum + (counts[s] ?? 0), 0)
          : (counts[f.value as CertificateStatusFilter] ?? 0)
        : null,
    }));
  });

  constructor() {
    effect((onCleanup) => {
      const query = {
        project: this.projectContext.selectedId(),
        status: this.status(),
        type: this.type(),
        search: this.search(),
        from: null,
        to: null,
        page: this.page() + 1,
        per_page: this.perPage(),
      };
      untracked(() => this.loading.set(true));
      const sub = this.gateway.certificates(query).subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load certificates.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    effect(() => {
      this.projectContext.selectedId();
      this.status();
      this.type();
      this.search();
      untracked(() => this.page.set(0));
    });
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }
}

function readStatus(value: string | null): string | null {
  return value && (VALUES as readonly string[]).includes(value) ? value : null;
}
