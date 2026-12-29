import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../../core/auth/auth.service';
import { saveBlob } from '../../../shared/files/file-viewer';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { Toast } from '../../../shared/ui/toast';
import { displayDate } from '../../../shared/util/dates';
import { PpeGateway } from '../ppe.gateway';
import { PpeBulkIssueResult, PpeRegisterLine } from '../ppe.models';

/**
 * After a save on Issue PPE: what was just given to whom, one line per item,
 * and below it the items skipped because the worker still holds a valid one.
 * Only this save; the PPE register keeps everything. Export to Excel gives the
 * same lines in the register's layout.
 */
@Component({
  selector: 'app-ppe-given-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatPaginatorModule, RouterLink],
  template: `
    <section class="panel panel--flush">
      <div class="panel__header">
        <div>
          <h2 #heading class="panel__title" tabindex="-1">PPE just issued</h2>
          <p class="panel__subtitle">{{ summary() }}</p>
        </div>
        <div class="actions">
          @if (canExport()) {
            <button mat-stroked-button type="button" [disabled]="exporting()" (click)="export()">
              <mat-icon>download</mat-icon>
              {{ exporting() ? 'Preparing…' : 'Export to Excel' }}
            </button>
          }
          <button mat-flat-button type="button" (click)="again.emit()">
            <mat-icon>add</mat-icon>
            Issue more PPE
          </button>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <caption class="sr-only">
            PPE just issued
          </caption>
          <thead>
            <tr>
              <th scope="col">Employee no</th>
              <th scope="col">Name</th>
              <th scope="col">PPE</th>
              <th scope="col">Size</th>
              <th scope="col" class="num">Qty</th>
              <th scope="col">Valid until</th>
            </tr>
          </thead>
          <tbody>
            @for (l of rows(); track $index) {
              <tr>
                <td class="mono">{{ l.employee?.employee_no }}</td>
                <td>{{ l.employee?.full_name }}</td>
                <td class="wrap">{{ itemText(l) }}</td>
                <td>{{ l.size ?? '—' }}</td>
                <td class="num">{{ l.qty }}</td>
                <td class="nowrap">{{ date(l.expires_on) || 'No expiry' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (result().given.length > perPage()) {
        <mat-paginator
          [length]="result().given.length"
          [pageIndex]="page()"
          [pageSize]="perPage()"
          [hidePageSize]="true"
          (page)="onPage($event)"
          aria-label="PPE just issued pages"
        />
      }
      <p class="note">
        This list closes when you leave the page. The
        <a routerLink="/ppe/register">PPE register</a> keeps every item given.
      </p>
    </section>

    @if (result().not_given.length > 0) {
      <section class="panel panel--flush">
        <h2 class="panel__title">Not given, still valid</h2>
        <div class="table-wrap table-wrap--limit">
          <table class="data-table">
            <caption class="sr-only">
              Items not given because the worker still holds a valid one
            </caption>
            <thead>
              <tr>
                <th scope="col">Employee no</th>
                <th scope="col">Name</th>
                <th scope="col">PPE skipped</th>
              </tr>
            </thead>
            <tbody>
              @for (w of result().not_given; track w.employee_no) {
                <tr>
                  <td class="mono">{{ w.employee_no }}</td>
                  <td>{{ w.full_name }}</td>
                  <td class="wrap">
                    @for (i of w.items; track i.name) {
                      <div>
                        {{ i.name }}
                        <span class="muted">
                          {{ i.valid_until ? 'valid until ' + date(i.valid_until) : 'no expiry' }}
                        </span>
                      </div>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
  styleUrl: '../../hse/ui/register.scss',
  styles: `
    .panel__header {
      flex-wrap: wrap;
    }
    .panel__title:focus {
      outline: none;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .data-table th.num,
    .data-table td.num {
      text-align: right;
    }
    .table-wrap--limit {
      max-height: 360px;
      overflow-y: auto;
    }
    .muted,
    .note {
      color: var(--mat-sys-on-surface-variant);
    }
    .note {
      margin: 0;
      padding: 12px 16px;
      border-top: 1px solid var(--mat-sys-outline-variant);
      font-size: 13px;
    }
    .note a {
      color: var(--app-link);
    }
  `,
})
export class PpeGivenList {
  private readonly ppe = inject(PpeGateway);
  private readonly toast = inject(Toast);
  private readonly auth = inject(AuthService);

  protected readonly canExport = computed(() => this.auth.can('ppe.given.export'));

  readonly result = input.required<PpeBulkIssueResult>();
  /** Issue more PPE was clicked. */
  readonly again = output();

  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly exporting = signal(false);
  protected readonly page = signal(0);
  protected readonly perPage = signal(25);
  protected readonly rows = computed(() => {
    const start = this.page() * this.perPage();
    return this.result().given.slice(start, start + this.perPage());
  });
  /** "2 workers · 5 items · issued on 24 Dec 2026 · First issue" */
  protected readonly summary = computed(() => {
    const { workers, given } = this.result();
    const pieces = given.reduce((sum, l) => sum + l.qty, 0);
    const first = given[0];
    return [
      `${workers} ${workers === 1 ? 'worker' : 'workers'}`,
      `${pieces} ${pieces === 1 ? 'piece' : 'pieces'}`,
      first ? `issued on ${displayDate(first.issued_on)}` : null,
      first?.reason?.name,
    ]
      .filter(Boolean)
      .join(' · ');
  });

  constructor() {
    // The save button is gone: start reading at the top of the list.
    afterNextRender(() => {
      const heading = this.heading().nativeElement;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView?.({ block: 'center' });
    });
  }

  protected date(value: string | null): string {
    return displayDate(value);
  }

  protected itemText(l: PpeRegisterLine): string {
    return givenItemText(l);
  }

  protected onPage(event: PageEvent): void {
    this.page.set(event.pageIndex);
  }

  protected export(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    const issues = [...new Set(this.result().given.map((l) => l.issue_id))];
    this.ppe.downloadGiven(issues).subscribe({
      next: ({ blob, fileName }) => {
        this.exporting.set(false);
        saveBlob(blob, fileName);
        this.toast.success(`Downloaded ${fileName}`);
      },
      error: (err: unknown) => {
        this.exporting.set(false);
        this.toast.error(apiErrorMessage(err, 'Could not prepare the Excel file.'));
      },
    });
  }
}

/** "Coverall · Light blue, Labour, XL (010622010032)" */
export function givenItemText(l: PpeRegisterLine): string {
  const variant = l.variant && l.variant !== 'Standard' ? ` · ${l.variant}` : '';
  return `${l.item?.name ?? '—'}${variant}${l.erp_item_code ? ` (${l.erp_item_code})` : ''}`;
}
