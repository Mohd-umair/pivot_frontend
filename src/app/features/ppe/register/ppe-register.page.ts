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
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { saveBlob } from '../../../shared/files/file-viewer';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { CountCard, CountCards } from '../../../shared/ui/count-cards';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill } from '../../../shared/ui/pill';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { businessToday, displayDate } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { HseGateway } from '../../hse/hse.gateway';
import { EMPTY_HSE_OPTIONS } from '../../hse/hse.models';
import { PpeGateway } from '../ppe.gateway';
import {
  PpeRegisterImportCounts,
  PpeRegisterLine,
  PpeRegisterQuery,
  PpeRegisterTotals,
} from '../ppe.models';
import { PpeRegisterImportDialog, PpeRegisterImportDialogData } from './ppe-register-import.dialog';

/**
 * PPE register (/ppe/register, ppe.given.view): every PPE item given,
 * newest first, like the site's paper "Site PPE Register Summary". Filters:
 * the top-bar project, worker search, item, reason, dates and deductions.
 * Download Excel gives the same rows in the form's layout (PR-029-01-F02).
 */
@Component({
  selector: 'app-ppe-register-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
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
    SelectSearch,
  ],
  template: `
    <app-page-header title="PPE register" [subtitle]="subtitle()">
      @if (importProjects().length > 0) {
        <button mat-stroked-button type="button" (click)="openImport()">
          <mat-icon>upload_file</mat-icon>
          Import old registers
        </button>
      }
      @if (canExport()) {
        <button
          mat-flat-button
          type="button"
          [disabled]="downloading() || totals()?.lines === 0"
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
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Item</mat-label>
          <mat-select [value]="item()" (valueChange)="item.set($event)">
            <mat-option [value]="null">All items</mat-option>
            @for (i of options().ppe_items; track i.id) {
              <mat-option [value]="i.id">{{ i.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-select" subscriptSizing="dynamic">
          <mat-label>Reason</mat-label>
          <mat-select [value]="reason()" (valueChange)="reason.set($event)">
            <mat-option [value]="null">All reasons</mat-option>
            @for (r of options().ppe_reasons; track r.id) {
              <mat-option [value]="r.id">{{ r.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-select register-select--small" subscriptSizing="dynamic">
          <mat-label>Workers</mat-label>
          <mat-select [value]="workers()" (valueChange)="workers.set($event)">
            <mat-option [value]="null">All workers</mat-option>
            <mat-option value="employees">Our employees</mat-option>
            <mat-option value="subcontractors">Subcontractors</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field class="register-date" subscriptSizing="dynamic">
          <mat-label>From</mat-label>
          <input
            matInput
            type="date"
            [max]="to() || today"
            [value]="from()"
            (change)="from.set($any($event.target).value)"
          />
        </mat-form-field>
        <mat-form-field class="register-date" subscriptSizing="dynamic">
          <mat-label>To</mat-label>
          <input
            matInput
            type="date"
            [min]="from()"
            [value]="to()"
            (change)="to.set($any($event.target).value)"
          />
        </mat-form-field>
        <mat-checkbox [checked]="deductionsOnly()" (change)="deductionsOnly.set($event.checked)">
          Only deductions
        </mat-checkbox>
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
        <mat-progress-bar mode="indeterminate" aria-label="Loading the PPE register" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">No PPE matches these filters.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              PPE register
            </caption>
            <thead>
              <tr>
                <th scope="col">Date issued</th>
                <th scope="col">Project</th>
                <th scope="col">Worker</th>
                <th scope="col">Trade / position</th>
                <th scope="col">PPE</th>
                <th scope="col" class="num">Qty</th>
                <th scope="col">Size</th>
                <th scope="col">Reason</th>
                <th scope="col" class="num">Deduction</th>
                <th scope="col">Valid until</th>
              </tr>
            </thead>
            <tbody>
              @for (l of rows(); track $index) {
                <tr>
                  <td class="nowrap">{{ date(l.issued_on) }}</td>
                  <td>
                    @if (l.project; as p) {
                      <span [matTooltip]="p.name">{{ p.code }}</span>
                    } @else {
                      —
                    }
                  </td>
                  <td>
                    @if (l.employee; as e) {
                      <a
                        class="row-link"
                        [routerLink]="['/employees', e.id]"
                        [queryParams]="{ section: 'ppe' }"
                        >{{ e.full_name }}</a
                      >
                      <div class="mono muted">{{ e.employee_no }}</div>
                    } @else if (l.subcontractor; as s) {
                      <strong>{{ s.worker_name }}</strong>
                      <div class="mono muted">{{ s.worker_id_no ?? '' }}</div>
                    } @else {
                      —
                    }
                  </td>
                  <td class="wrap">
                    @if (l.subcontractor; as s) {
                      <app-pill>Subcontractor</app-pill> {{ s.name }}
                    } @else {
                      {{ l.employee?.position ?? '—' }}
                    }
                  </td>
                  <td class="wrap">
                    {{ l.item?.name ?? '—' }}
                    @if (l.variant && l.variant !== 'Standard') {
                      <span class="muted">· {{ l.variant }}</span>
                    }
                  </td>
                  <td class="num">{{ l.qty }}</td>
                  <td>{{ l.size ?? '—' }}</td>
                  <td class="wrap">{{ l.reason?.name ?? '—' }}</td>
                  <td class="num">
                    @if (l.deduction_amount !== null) {
                      <app-pill tone="warning"
                        >{{ l.deduction_amount | number: '1.0-2' }} AED</app-pill
                      >
                    }
                  </td>
                  <td class="nowrap">
                    @if (l.returned_on) {
                      <span class="muted">Returned {{ date(l.returned_on) }}</span>
                    } @else {
                      {{ date(l.expires_on) || 'No expiry' }}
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
          aria-label="PPE register pages"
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
      width: 170px;
    }
    .data-table th.num,
    .data-table td.num {
      text-align: right;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
    div.muted {
      font-size: 12px;
    }
    .data-table td.wrap {
      min-width: 100px;
      max-width: 220px;
    }
  `,
})
export class PpeRegisterPage {
  private readonly gateway = inject(PpeGateway);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  protected readonly projectContext = inject(ProjectContextService);
  /** The file holds the projects where the user may export: the picked one, or any. */
  protected readonly canExport = computed(() =>
    this.auth.can('ppe.given.export', this.projectContext.selectedId()),
  );

  protected readonly date = displayDate;
  protected readonly today = businessToday();
  protected readonly options = toSignal(
    inject(HseGateway)
      .options()
      .pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );

  protected readonly item = signal<string | null>(null);
  protected readonly reason = signal<string | null>(null);
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly deductionsOnly = signal(false);
  protected readonly workers = signal<PpeRegisterQuery['workers']>(null);
  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(50);

  protected readonly rows = signal<readonly PpeRegisterLine[]>([]);
  protected readonly total = signal(0);
  protected readonly totals = signal<PpeRegisterTotals | null>(null);
  protected readonly cards = computed<CountCard[]>(() => {
    const t = this.totals();
    return [
      { label: 'Items given', value: t?.lines ?? null, icon: 'list_alt' },
      { label: 'Pieces', value: t?.qty ?? null, icon: 'inventory_2' },
      { label: 'Deductions', value: t?.deductions ?? null, icon: 'payments', suffix: ' AED' },
    ];
  });
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly downloading = signal(false);
  /** Bumped after an import, so the list loads again. */
  private readonly reload = signal(0);

  /** Projects an old register can be imported for. */
  protected readonly importProjects = computed(() =>
    this.projectContext
      .projects()
      .filter((p) => this.auth.can('ppe.given.import', p.id))
      .map((p) => ({ id: p.id, label: projectLabel(p) })),
  );

  private readonly query = computed<PpeRegisterQuery>(() => ({
    project: this.projectContext.selectedId(),
    item: this.item(),
    reason: this.reason(),
    from: this.from() || null,
    to: this.to() || null,
    search: this.search(),
    deductions_only: this.deductionsOnly(),
    workers: this.workers(),
  }));

  protected readonly filtered = computed(
    () =>
      this.item() !== null ||
      this.reason() !== null ||
      this.from() !== '' ||
      this.to() !== '' ||
      this.deductionsOnly() ||
      this.workers() !== null ||
      this.searchText() !== '',
  );

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `Every PPE item given to workers · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  constructor() {
    effect((onCleanup) => {
      this.reload();
      const query = this.query();
      const page = this.page() + 1;
      const perPage = this.perPage();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.register(query, page, perPage).subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.total.set(r.meta.total);
          this.totals.set(r.totals);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the PPE register.'));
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

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  protected clear(): void {
    this.item.set(null);
    this.reason.set(null);
    this.from.set('');
    this.to.set('');
    this.deductionsOnly.set(false);
    this.workers.set(null);
    this.searchText.set('');
  }

  protected openImport(): void {
    const projects = this.importProjects();
    const selected = this.projectContext.selectedId();
    this.dialog
      .open<PpeRegisterImportDialog, PpeRegisterImportDialogData, PpeRegisterImportCounts>(
        PpeRegisterImportDialog,
        {
          data: { projects, project: projects.some((p) => p.id === selected) ? selected : null },
          width: '1040px',
          maxWidth: '96vw',
          autoFocus: false,
        },
      )
      .afterClosed()
      .subscribe((counts) => {
        if (!counts) return;
        this.reload.update((n) => n + 1);
        this.snackBar.open(
          `Imported ${counts.lines ?? counts.rows} PPE lines for ${counts.workers} workers.`,
          'Dismiss',
          { duration: 6000 },
        );
      });
  }

  protected download(): void {
    if (this.downloading()) return;
    this.downloading.set(true);
    this.gateway.downloadRegister(this.query()).subscribe({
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
