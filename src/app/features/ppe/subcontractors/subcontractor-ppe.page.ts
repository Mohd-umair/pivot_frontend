import { DecimalPipe } from '@angular/common';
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
import { debounceTime, distinctUntilChanged, filter } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { CountCard, CountCards } from '../../../shared/ui/count-cards';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill } from '../../../shared/ui/pill';
import { displayDate } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { PpeGateway } from '../ppe.gateway';
import { SubcontractorPpeIssue } from '../ppe.models';
import { SubcontractorPpeDialog, SubcontractorPpeDialogData } from './subcontractor-ppe.dialog';

/**
 * Subcontractor PPE (/ppe/subcontractors, ppe.subcontractors.view): PPE given to
 * subcontractor workers, who are not in the employee list. Giving, changing and
 * deleting: ppe.subcontractors.add / edit / delete on the project. It counts in the
 * project's stock and the PPE register, with no expiry alerts.
 */
@Component({
  selector: 'app-subcontractor-ppe-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTooltipModule,
    CountCards,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header title="Subcontractor PPE" [subtitle]="subtitle()">
      @if (canGive()) {
        <button mat-flat-button type="button" (click)="edit(null)">
          <mat-icon>add</mat-icon>
          Give PPE
        </button>
      }
    </app-page-header>

    <app-count-cards [cards]="cards()" />

    <div class="register-filters">
      <mat-form-field class="register-search" subscriptSizing="dynamic">
        <mat-icon matPrefix aria-hidden="true">search</mat-icon>
        <mat-label>Search company, name or ID</mat-label>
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
        <mat-progress-bar mode="indeterminate" aria-label="Loading subcontractor PPE" />
      } @else {
        <div class="progress-spacer"></div>
      }
      @if (!loading() && rows().length === 0) {
        <p class="empty">No PPE given to subcontractor workers yet.</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Subcontractor PPE
            </caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Project</th>
                <th scope="col">Company</th>
                <th scope="col">Worker</th>
                <th scope="col">PPE</th>
                <th scope="col">Reason</th>
                <th scope="col" class="num">Deduction</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.id) {
                <tr>
                  <td class="nowrap">{{ date(r.issued_on) }}</td>
                  <td>
                    @if (r.project; as p) {
                      <span [matTooltip]="p.name">{{ p.code }}</span>
                    }
                  </td>
                  <td class="wrap">{{ r.subcontractor?.name ?? '—' }}</td>
                  <td>
                    <strong>{{ r.worker_name }}</strong>
                    @if (r.worker_id_no) {
                      <div class="mono muted">{{ r.worker_id_no }}</div>
                    }
                  </td>
                  <td class="wrap">{{ summary(r) }}</td>
                  <td class="wrap">{{ r.reason?.name ?? '—' }}</td>
                  <td class="num">
                    @if (r.deduction_amount !== null) {
                      <app-pill tone="warning"
                        >{{ r.deduction_amount | number: '1.0-2' }} AED</app-pill
                      >
                    }
                  </td>
                  <td class="actions">
                    @if (may('edit', r)) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="edit(r)"
                        aria-label="Edit subcontractor PPE"
                        matTooltip="Edit"
                      >
                        <mat-icon>edit</mat-icon>
                      </button>
                    }
                    @if (may('delete', r)) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="remove(r)"
                        aria-label="Delete subcontractor PPE"
                        matTooltip="Delete"
                      >
                        <mat-icon>delete</mat-icon>
                      </button>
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
          aria-label="Subcontractor PPE pages"
        />
      }
    </section>
  `,
  styleUrls: ['../../admin/admin.scss', '../../hse/ui/register.scss'],
  styles: `
    .data-table th.num,
    .data-table td.num {
      text-align: right;
    }
    .data-table td.actions {
      width: 96px;
      text-align: right;
    }
    .data-table td.wrap {
      min-width: 100px;
      max-width: 280px;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
      font-size: 12px;
    }
  `,
})
export class SubcontractorPpePage {
  private readonly gateway = inject(PpeGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly projectContext = inject(ProjectContextService);

  protected readonly date = displayDate;
  protected readonly canGive = computed(() => this.auth.can('ppe.subcontractors.add'));

  protected readonly searchText = signal('');
  private readonly search = toSignal(
    toObservable(this.searchText).pipe(debounceTime(300), distinctUntilChanged()),
    { initialValue: '' },
  );
  protected readonly page = signal(0);
  protected readonly perPage = signal(25);
  protected readonly rows = signal<readonly SubcontractorPpeIssue[]>([]);
  protected readonly total = signal(0);
  protected readonly cards = computed<CountCard[]>(() => [
    { label: 'PPE records', value: this.total(), icon: 'engineering' },
  ]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly reload = signal(0);

  protected readonly subtitle = computed(() => {
    const p = this.projectContext.selected();
    return `PPE given to subcontractor workers · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  constructor() {
    effect((onCleanup) => {
      const project = this.projectContext.selectedId();
      const search = this.search();
      const page = this.page() + 1;
      const perPage = this.perPage();
      this.reload();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.subcontractorIssues(project, search, page, perPage).subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.total.set(r.meta.total);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load subcontractor PPE.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    effect(() => {
      this.projectContext.selectedId();
      this.search();
      untracked(() => this.page.set(0));
    });
  }

  protected may(action: 'edit' | 'delete', r: SubcontractorPpeIssue): boolean {
    return this.auth.can(`ppe.subcontractors.${action}`, r.project?.id ?? null);
  }

  protected summary(r: SubcontractorPpeIssue): string {
    return r.items
      .map((l) => `${l.item.name}${l.variant ? ` (${l.variant.label})` : ''} × ${l.qty}`)
      .join(', ');
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  protected edit(issue: SubcontractorPpeIssue | null): void {
    this.dialog
      .open<SubcontractorPpeDialog, SubcontractorPpeDialogData, SubcontractorPpeIssue>(
        SubcontractorPpeDialog,
        {
          data: { issue, project: this.projectContext.selectedId() },
          autoFocus: 'first-tabbable',
        },
      )
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast(issue ? 'PPE saved' : 'PPE given');
        this.reload.update((n) => n + 1);
      });
  }

  protected remove(r: SubcontractorPpeIssue): void {
    confirmAction(this.dialog, {
      title: 'Delete this PPE record?',
      message: `PPE given to ${r.worker_name ?? 'the worker'} (${r.subcontractor?.name ?? 'subcontractor'}) on ${this.date(r.issued_on)}. It comes off the register and back into the project's stock.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.gateway.removeSubcontractorIssue(r.id).subscribe({
          next: () => {
            this.toast('PPE record deleted');
            this.reload.update((n) => n + 1);
          },
          error: (err: unknown) => this.toast(apiErrorMessage(err)),
        }),
      );
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Dismiss', { duration: 4000 });
  }
}
