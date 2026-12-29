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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ProjectContextService } from '../../../core/project/project-context.service';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { confirmAction } from '../../../shared/ui/confirm.dialog';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pill } from '../../../shared/ui/pill';
import { displayDate } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { PpeGateway } from '../ppe.gateway';
import { PpeAllotment, PpeStockRow } from '../ppe.models';
import { PpeAllotmentDialog, PpeAllotmentDialogData } from './ppe-allotment.dialog';

/**
 * Project stock (/ppe/allotments, ppe.stock.view): the PPE the central
 * store sent to each project (allotments) and, for the project picked in the
 * top bar, what is left after giving it to workers. The central store
 * records, changes and deletes allotments: ppe.stock.add / edit / delete, company-wide.
 */
@Component({
  selector: 'app-ppe-allotments-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    MatButtonModule,
    MatIconModule,
    MatPaginatorModule,
    MatProgressBarModule,
    MatTooltipModule,
    Card,
    PageHeader,
    Pill,
  ],
  template: `
    <app-page-header title="Project stock" [subtitle]="subtitle()">
      @if (canAdd()) {
        <button mat-flat-button type="button" (click)="edit(null)">
          <mat-icon>add</mat-icon>
          New allotment
        </button>
      }
    </app-page-header>

    <div class="stack">
      <app-card
        title="Stock"
        [subtitle]="
          project()
            ? 'Sent by the store, given to workers, and what is left.'
            : 'Choose a project in the top bar to see its stock.'
        "
      >
        @if (project() && short() > 0) {
          <app-pill cardStatus tone="danger">{{ short() }} short</app-pill>
        }
        @if (stockLoading()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading the stock" />
        }
        @if (stockError(); as message) {
          <div class="error-banner" role="alert">
            <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
          </div>
        }
        @if (project()) {
          @if (!stockLoading() && stock().length === 0) {
            <p class="empty">Nothing sent to or given on this project yet.</p>
          } @else if (stock().length > 0) {
            <div class="table-wrap">
              <table class="data-table">
                <caption class="sr-only">
                  Stock
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Colour / size</th>
                    <th scope="col">ERP code</th>
                    <th scope="col" class="num">Sent</th>
                    <th scope="col" class="num">Given</th>
                    <th scope="col" class="num">Left</th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of stock(); track $index) {
                    <tr>
                      <td>{{ s.item.name }}</td>
                      <td>{{ s.variant?.label ?? 'Not set' }}</td>
                      <td class="mono">{{ s.variant?.erp_item_code ?? '—' }}</td>
                      <td class="num">{{ s.allotted | number }}</td>
                      <td class="num">{{ s.given | number }}</td>
                      <td class="num">
                        <strong [class.negative]="s.balance < 0">{{ s.balance | number }}</strong>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        }
      </app-card>

      <app-card flush title="Allotments" subtitle="PPE the central store sent, newest first.">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading allotments" />
        }
        @if (error(); as message) {
          <div class="error-banner" role="alert">
            <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
          </div>
        }
        @if (!loading() && rows().length === 0) {
          <p class="empty">No PPE has been sent{{ project() ? ' to this project' : '' }} yet.</p>
        } @else if (rows().length > 0) {
          <div class="table-wrap">
            <table class="data-table">
              <caption class="sr-only">
                Allotments
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Project</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Items</th>
                  <th scope="col" class="num">Total</th>
                  @if (canEdit() || canDelete()) {
                    <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (a of rows(); track a.id) {
                  <tr>
                    <td class="nowrap">{{ date(a.allotted_on) }}</td>
                    <td>
                      @if (a.project; as p) {
                        <span [matTooltip]="p.name">{{ p.code }}</span>
                      }
                    </td>
                    <td class="mono">{{ a.reference ?? '—' }}</td>
                    <td class="wrap">{{ summary(a) }}</td>
                    <td class="num">{{ a.total_qty | number }}</td>
                    @if (canEdit() || canDelete()) {
                      <td class="actions">
                        @if (canEdit()) {
                          <button
                            mat-icon-button
                            type="button"
                            (click)="edit(a)"
                            aria-label="Edit allotment"
                            matTooltip="Edit"
                          >
                            <mat-icon>edit</mat-icon>
                          </button>
                        }
                        @if (canDelete()) {
                          <button
                            mat-icon-button
                            type="button"
                            (click)="remove(a)"
                            aria-label="Delete allotment"
                            matTooltip="Delete"
                          >
                            <mat-icon>delete</mat-icon>
                          </button>
                        }
                      </td>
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
            aria-label="Allotment pages"
          />
        }
      </app-card>
    </div>
  `,
  styleUrls: ['../../admin/admin.scss', '../../hse/ui/register.scss'],
  styles: `
    .stack {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .data-table th.num,
    .data-table td.num {
      text-align: right;
    }
    .data-table td.actions {
      width: 96px;
      text-align: right;
    }
    .negative {
      color: var(--mat-sys-error);
    }
  `,
})
export class PpeAllotmentsPage {
  private readonly gateway = inject(PpeGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly projectContext = inject(ProjectContextService);

  protected readonly date = displayDate;
  protected readonly project = this.projectContext.selected;
  /** Sending PPE is a central-store job: a company-wide grant only. */
  protected readonly canAdd = computed(() => this.auth.canCompanyWide('ppe.stock.add'));
  protected readonly canEdit = computed(() => this.auth.canCompanyWide('ppe.stock.edit'));
  protected readonly canDelete = computed(() => this.auth.canCompanyWide('ppe.stock.delete'));

  protected readonly page = signal(0);
  protected readonly perPage = signal(25);
  protected readonly rows = signal<readonly PpeAllotment[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly stock = signal<readonly PpeStockRow[]>([]);
  protected readonly stockLoading = signal(false);
  protected readonly stockError = signal<string | null>(null);
  /** Lines given beyond what was sent. */
  protected readonly short = computed(() => this.stock().filter((s) => s.balance < 0).length);

  /** Bumped after a change, so both tables load again. */
  private readonly reload = signal(0);

  protected readonly subtitle = computed(() => {
    const p = this.project();
    return `PPE sent by the central store · ${p ? projectLabel(p) : 'all your projects'}`;
  });

  constructor() {
    effect((onCleanup) => {
      const project = this.projectContext.selectedId();
      const page = this.page() + 1;
      const perPage = this.perPage();
      this.reload();
      untracked(() => this.loading.set(true));
      const sub = this.gateway.allotments(project, page, perPage).subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.total.set(r.meta.total);
          this.error.set(null);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the allotments.'));
          this.loading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    effect((onCleanup) => {
      const project = this.projectContext.selectedId();
      this.reload();
      untracked(() => {
        this.stock.set([]);
        this.stockError.set(null);
        this.stockLoading.set(project !== null);
      });
      if (project === null) return;
      const sub = this.gateway.stock(project).subscribe({
        next: (rows) => {
          this.stock.set(rows);
          this.stockLoading.set(false);
        },
        error: (err: unknown) => {
          this.stockError.set(apiErrorMessage(err, 'Could not load the stock.'));
          this.stockLoading.set(false);
        },
      });
      onCleanup(() => sub.unsubscribe());
    });

    // Another project starts the list again at page 1.
    effect(() => {
      this.projectContext.selectedId();
      untracked(() => this.page.set(0));
    });
  }

  protected summary(a: PpeAllotment): string {
    return a.items
      .map((l) => `${l.item?.name ?? '?'}${l.variant ? ` (${l.variant.label})` : ''} × ${l.qty}`)
      .join(', ');
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }

  protected edit(allotment: PpeAllotment | null): void {
    this.dialog
      .open<PpeAllotmentDialog, PpeAllotmentDialogData, PpeAllotment>(PpeAllotmentDialog, {
        data: { allotment, project: this.projectContext.selectedId() },
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.toast(allotment ? 'Allotment saved' : 'Allotment added');
        this.reload.update((n) => n + 1);
      });
  }

  protected remove(a: PpeAllotment): void {
    confirmAction(this.dialog, {
      title: 'Delete this allotment?',
      message: `${a.total_qty} pieces sent to ${a.project?.code ?? 'the project'} on ${this.date(a.allotted_on)}. The project's stock goes down by the same amount.`,
      confirmLabel: 'Delete allotment',
      destructive: true,
    })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() =>
        this.gateway.removeAllotment(a.id).subscribe({
          next: () => {
            this.toast('Allotment deleted');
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
