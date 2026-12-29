import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, filter } from 'rxjs';

import { ProjectContextService } from '../../core/project/project-context.service';
import { apiErrorMessage } from '../../shared/http/api-error';
import { PageHeader } from '../../shared/ui/page-header';
import { Pill } from '../../shared/ui/pill';
import { displayDate, displayDateTime } from '../../shared/util/dates';
import { ProjectLike, projectLabel, projectShort } from '../../shared/util/project-label';
import { StatusFilter, StatusFilterOption } from '../hse/ui/status-filter';
import { AttendanceGateway } from './attendance.gateway';
import {
  TransferList,
  TransferRequestPage,
  TransferRequestQuery,
  TransferRequestRow,
} from './attendance.models';
import { TransferDecisionData, TransferDecisionDialog } from './transfer-decision.dialog';

const EMPTY: Record<TransferList, string> = {
  waiting: 'No worker is waiting for your OK.',
  decided: 'Nothing has been decided yet.',
  erp: 'The ERP is up to date with every approved transfer.',
};

/**
 * Transfer requests (/attendance/transfers, attendance.transfer-requests.view): workers of
 * other projects who punch at the user's site. OK transfers them, Reject keeps
 * them where they are. The bell opens it with ?search=<employee no>.
 */
@Component({
  selector: 'app-transfer-requests-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTooltipModule,
    PageHeader,
    Pill,
    StatusFilter,
  ],
  template: `
    <app-page-header title="Transfer requests" [subtitle]="subtitle()" />

    <div class="register-filters">
      <app-status-filter
        label="Transfer requests to show"
        [options]="tabs()"
        [value]="list()"
        (valueChange)="setList($event)"
      />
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

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>
        {{ message }}
      </div>
    }
    @if (list() === 'erp') {
      <p class="hint">
        These workers were transferred here, but the ERP still shows their old project. Ask the ERP
        team to change it.
      </p>
    }

    <section class="panel panel--flush">
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading transfer requests" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">{{ emptyText() }}</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Transfer requests
            </caption>
            <thead>
              <tr>
                <th scope="col">Worker</th>
                @if (list() === 'waiting') {
                  <th scope="col">Trade / position</th>
                  <th scope="col">Current project</th>
                  <th scope="col">Punched at</th>
                  <th scope="col">Days in a row</th>
                  <th scope="col">Last punch</th>
                  <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
                } @else {
                  <th scope="col">Old project</th>
                  <th scope="col">{{ list() === 'erp' ? 'New project' : 'Punched at' }}</th>
                  @if (list() === 'decided') {
                    <th scope="col">Decision</th>
                  }
                  <th scope="col">Decided by</th>
                  <th scope="col">Decided on</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.id) {
                <tr>
                  <td class="wrap name">
                    @if (r.employee.can_open) {
                      <a class="row-link" [routerLink]="['/employees', r.employee.id]">{{
                        r.employee.full_name
                      }}</a>
                    } @else {
                      <strong>{{ r.employee.full_name }}</strong>
                    }
                    <div class="mono muted small">{{ r.employee.employee_no }}</div>
                  </td>
                  @if (list() === 'waiting') {
                    <td class="wrap">{{ r.employee.position?.title ?? '—' }}</td>
                    <td class="wrap">{{ short(r.employee.project) }}</td>
                    <td class="wrap site">
                      <div>{{ sites(r) }}</div>
                      <div class="muted small">{{ r.site.device }}</div>
                    </td>
                    <td>
                      <app-pill tone="warning"
                        >{{ r.days }} {{ r.days === 1 ? 'day' : 'days' }}</app-pill
                      >
                      <div class="muted small nowrap">since {{ date(r.since) }}</div>
                    </td>
                    <td class="nowrap">{{ dateTime(r.last_punch_at) }}</td>
                    <td class="actions">
                      @if (r.choices.length > 0) {
                        <div class="decide">
                          <button
                            mat-stroked-button
                            type="button"
                            [attr.aria-label]="'Reject ' + r.employee.full_name"
                            (click)="decide(r, 'reject')"
                          >
                            Reject
                          </button>
                          <button
                            mat-flat-button
                            type="button"
                            [attr.aria-label]="'OK, transfer ' + r.employee.full_name"
                            (click)="decide(r, 'approve')"
                          >
                            OK
                          </button>
                        </div>
                      }
                    </td>
                  } @else {
                    <td class="wrap">{{ short(r.from_project) }}</td>
                    <td class="wrap">{{ r.to_project ? short(r.to_project) : sites(r) }}</td>
                    @if (list() === 'decided') {
                      <td class="wrap">
                        <app-pill [tone]="r.status === 'approved' ? 'success' : 'neutral'">{{
                          r.status === 'approved' ? 'Transferred' : 'Rejected'
                        }}</app-pill>
                        @if (r.note) {
                          <div class="muted small">{{ r.note }}</div>
                        }
                      </td>
                    }
                    <td class="wrap">{{ r.decided_by ?? '—' }}</td>
                    <td class="nowrap">{{ dateTime(r.decided_at) }}</td>
                  }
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
          aria-label="Pages of transfer requests"
        />
      }
    </section>
  `,
  styleUrls: ['../admin/admin.scss', '../hse/ui/register.scss', './attendance-table.scss'],
  styles: `
    .hint {
      margin: 0 0 12px;
      font-size: 13px;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
    .decide {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
  `,
})
export class TransferRequestsPage {
  private readonly gateway = inject(AttendanceGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly projectContext = inject(ProjectContextService);

  protected readonly date = displayDate;
  protected readonly dateTime = displayDateTime;

  protected readonly list = signal<TransferList>('waiting');
  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(50);
  private readonly reload = signal(0);

  protected readonly answer = signal<TransferRequestPage | null>(null);
  protected readonly rows = computed(() => this.answer()?.data ?? []);
  protected readonly total = computed(() => this.answer()?.meta.total ?? 0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly tabs = computed<readonly StatusFilterOption[]>(() => {
    const totals = this.answer()?.totals;
    return [
      {
        value: 'waiting',
        label: 'Waiting for OK',
        icon: 'schedule',
        tone: 'due',
        count: totals?.waiting ?? null,
      },
      { value: 'decided', label: 'Decided', icon: 'check_circle', tone: 'valid', count: null },
      {
        value: 'erp',
        label: 'ERP update pending',
        icon: 'sync',
        tone: 'neutral',
        count: totals?.erp ?? null,
      },
    ];
  });

  private readonly query = computed<TransferRequestQuery>(() => ({
    list: this.list(),
    project: this.projectContext.selectedId(),
    search: this.search(),
  }));

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `Workers of other projects who punch at your site · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  protected readonly emptyText = computed(() =>
    this.search().trim() ? 'No worker matches your search.' : EMPTY[this.list()],
  );

  constructor() {
    // From the bell, also when this page is already open.
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        const search = params.get('search');
        if (search !== null) {
          this.list.set('waiting');
          this.searchText.set(search);
        }
      });

    // A new filter starts again at page 1.
    effect(() => {
      this.query();
      untracked(() => this.page.set(0));
    });

    effect((onCleanup) => {
      const query = this.query();
      const page = this.page() + 1;
      const perPage = this.perPage();
      this.reload();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.transferRequests(query, page, perPage).subscribe({
        next: (a) => {
          this.answer.set(a);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the transfer requests.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });
  }

  protected setList(value: string | null): void {
    // The columns differ per list, so the old rows go away at once.
    this.answer.update((a) => (a ? { ...a, data: [], meta: { total: 0 } } : a));
    this.list.set((value as TransferList | null) ?? 'waiting');
  }

  protected short(p: ProjectLike | null): string {
    return p ? projectShort(p) : 'No project';
  }

  protected sites(r: TransferRequestRow): string {
    return r.site.projects.map((p) => projectShort(p)).join(' or ');
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  protected decide(request: TransferRequestRow, action: TransferDecisionData['action']): void {
    this.dialog
      .open<TransferDecisionDialog, TransferDecisionData, TransferRequestRow>(
        TransferDecisionDialog,
        { data: { request, action } },
      )
      .afterClosed()
      .pipe(filter((saved) => saved !== undefined))
      .subscribe((saved) => {
        const name = saved.employee.full_name;
        this.snackBar.open(
          saved.to_project
            ? `${name} is now on ${projectShort(saved.to_project)}`
            : `Request for ${name} rejected`,
          'Dismiss',
          { duration: 5000 },
        );
        this.reload.update((n) => n + 1);
      });
  }
}
