import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  model,
  signal,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';

import { Pill, Tone } from '../../../shared/ui/pill';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { displayDate } from '../../../shared/util/dates';
import { PpeItemOption } from '../../hse/hse.models';
import { PpeWorkerLastSize } from '../ppe.models';

export const MAX_QTY = 50;

/** "Labour, 42 (010622010079)"; a colour / size without an ERP code has no brackets. */
export function variantText(v: PpeItemOption['variants'][number]): string {
  return v.erp_item_code ? `${v.label} (${v.erp_item_code})` : v.label;
}

/** One worker's own colour / size and quantity of an item. */
export interface WorkerSize {
  readonly id: string;
  readonly employee_no: string;
  readonly full_name: string;
  /** What they got last: "42, 12-Jan-2026"; '' = never given. */
  readonly last: string;
  /** If the last one is still valid. */
  readonly status: { readonly text: string; readonly tone: Tone };
  /** Id of the colour / size; '' = not chosen yet. */
  readonly variant: string;
  /** Typed size, for an item without a list of colours / sizes. */
  readonly size: string;
  readonly qty: number;
}

/** "Expires in 12 days", "Expired 5 days ago"..., as a coloured label. */
export function lastStatus(last: PpeWorkerLastSize['last']): WorkerSize['status'] {
  if (!last) return { text: 'Never given', tone: 'neutral' };
  if (last.days_left === null) return { text: 'Valid, no expiry', tone: 'success' };
  const n = Math.abs(last.days_left);
  const days = `${n} ${n === 1 ? 'day' : 'days'}`;
  switch (last.status) {
    case 'overdue':
      return { text: `Expired ${days} ago`, tone: 'danger' };
    case 'due_soon':
      return { text: n === 0 ? 'Expires today' : `Expires in ${days}`, tone: 'warning' };
    default:
      return { text: `Valid, expires in ${days}`, tone: 'success' };
  }
}

/**
 * A worker's row, with the size they got last already chosen. When that exact
 * colour / size is not on offer any more, the only one with the same size is
 * taken; otherwise it stays empty for the user to choose.
 */
export function startSize(item: PpeItemOption, worker: PpeWorkerLastSize, qty: number): WorkerSize {
  const { last } = worker;
  const same = item.variants.filter(
    (v) => !!last?.size && v.size?.toLowerCase() === last.size.toLowerCase(),
  );
  const variant =
    item.variants.find((v) => v.id === last?.variant) ?? (same.length === 1 ? same[0] : null);
  return {
    id: worker.id,
    employee_no: worker.employee_no,
    full_name: worker.full_name,
    last: last ? [last.label, displayDate(last.issued_on)].filter(Boolean).join(', ') : '',
    status: lastStatus(last),
    variant: variant?.id ?? '',
    size: item.variants.length === 0 ? (last?.size ?? '') : '',
    qty,
  };
}

/** No size chosen yet (for an item with a list to choose from, that must be done). */
export function hasNoSize(row: WorkerSize): boolean {
  return !row.variant && !row.size;
}

/** The rows without a size first, so the user does not have to look for them. */
export function emptyFirst(rows: readonly WorkerSize[]): readonly WorkerSize[] {
  return [...rows.filter(hasNoSize), ...rows.filter((r) => !hasNoSize(r))];
}

/** The list under an item on Issue PPE where every chosen worker has their own size. */
@Component({
  selector: 'app-ppe-worker-sizes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatFormFieldModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    Pill,
    SelectSearch,
  ],
  template: `
    @if (rows().length > 10) {
      <mat-form-field class="search" subscriptSizing="dynamic">
        <mat-label>Search worker by name or employee no</mat-label>
        <input
          matInput
          autocomplete="off"
          maxlength="100"
          [value]="text()"
          (input)="text.set($any($event.target).value)"
        />
      </mat-form-field>
    }
    <div class="line line--head" aria-hidden="true">
      <span>Worker</span>
      <span>Status</span>
      <span>Last time</span>
      <span>{{ item().variants.length > 0 ? 'Colour / size' : 'Size (if any)' }}</span>
      <span>Quantity</span>
    </div>
    <ul [attr.aria-label]="'Size per worker: ' + item().name">
      @for (r of shown(); track r.id) {
        <li class="line">
          <span>{{ r.full_name }} ({{ r.employee_no }})</span>
          <span
            ><app-pill [tone]="r.status.tone">{{ r.status.text }}</app-pill></span
          >
          <span class="muted">{{ r.last || '—' }}</span>
          <mat-form-field subscriptSizing="dynamic" [class.missing]="showMissing() && missing(r)">
            @if (item().variants.length > 0) {
              <mat-select
                placeholder="Choose"
                [value]="r.variant"
                (selectionChange)="change(r.id, { variant: $event.value })"
                [aria-label]="'Colour / size for ' + r.full_name"
              >
                <mat-select-trigger>
                  @if (variantOf(r); as v) {
                    {{ v.label }}
                    @if (v.erp_item_code) {
                      <span class="code">({{ v.erp_item_code }})</span>
                    }
                  }
                </mat-select-trigger>
                @for (v of item().variants; track v.id) {
                  <mat-option [value]="v.id">{{ variantText(v) }}</mat-option>
                }
              </mat-select>
            } @else {
              <input
                matInput
                maxlength="20"
                [value]="r.size"
                (change)="change(r.id, { size: $any($event.target).value.trim() })"
                [attr.aria-label]="'Size for ' + r.full_name"
              />
            }
          </mat-form-field>
          <input
            class="qty"
            type="number"
            min="1"
            [max]="maxQty"
            [value]="r.qty"
            (change)="setQty(r.id, $any($event.target))"
            [attr.aria-label]="'Quantity for ' + r.full_name"
          />
        </li>
      } @empty {
        <li class="muted">No workers match this search.</li>
      }
    </ul>
    @if (found().length > 10) {
      <mat-paginator
        [length]="found().length"
        [pageIndex]="page()"
        [pageSize]="perPage()"
        [pageSizeOptions]="[10, 25, 50]"
        (page)="onPage($event)"
        aria-label="Pages of workers"
      />
    }
  `,
  styles: `
    :host {
      display: block;
      padding: 4px 12px 8px;
      border: 1px solid var(--app-card-border);
      border-radius: 8px;
      background: var(--app-card-bg);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .search {
      width: min(360px, 100%);
      margin-top: 8px;
    }
    .line {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) 170px minmax(0, 0.8fr) minmax(0, 1.5fr) 72px;
      gap: 4px 12px;
      align-items: center;
      padding: 6px 0;
    }
    li.line + li.line {
      border-top: 1px solid var(--app-rule);
    }
    .line--head {
      font: 600 11px/16px var(--app-font);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--app-label);
    }
    mat-form-field {
      --mat-form-field-container-height: 40px;
      --mat-form-field-container-vertical-padding: 8px;
    }
    .missing {
      --mat-form-field-outlined-outline-color: var(--mat-sys-error);
      --mat-select-placeholder-text-color: var(--mat-sys-error);
    }
    .qty {
      box-sizing: border-box;
      width: 72px;
      height: 40px;
      border: 1px solid var(--app-card-border);
      border-radius: 8px;
      background: none;
      color: inherit;
      font: 600 15px/24px var(--app-font);
      text-align: center;
    }
    @media (max-width: 700px) {
      .line--head,
      .code {
        display: none;
      }
      .line {
        grid-template-columns: minmax(0, 1fr) 72px;
      }
      .line > span {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class PpeWorkerSizes {
  readonly item = input.required<PpeItemOption>();
  readonly rows = model.required<readonly WorkerSize[]>();
  /** Mark the workers without a size in red (Next was pressed). */
  readonly showMissing = input(false);

  protected readonly maxQty = MAX_QTY;
  protected readonly variantText = variantText;
  protected readonly text = signal('');
  protected readonly perPage = signal(10);
  protected readonly found = computed(() => {
    const words = this.text().toLowerCase().split(/\s+/);
    return this.rows().filter((r) => {
      const all = `${r.full_name} ${r.employee_no}`.toLowerCase();
      return words.every((w) => all.includes(w));
    });
  });
  /** Back to the first page when the search or the order of the rows changes, not when a size does. */
  private readonly order = computed(() =>
    this.found()
      .map((r) => r.id)
      .join(),
  );
  protected readonly page = linkedSignal({ source: this.order, computation: () => 0 });
  protected readonly shown = computed(() => {
    const from = this.page() * this.perPage();
    return this.found().slice(from, from + this.perPage());
  });

  protected variantOf(row: WorkerSize): PpeItemOption['variants'][number] | undefined {
    return this.item().variants.find((v) => v.id === row.variant);
  }

  protected missing(row: WorkerSize): boolean {
    return this.item().variants.length > 0 && hasNoSize(row);
  }

  protected change(id: string, values: Partial<WorkerSize>): void {
    this.rows.update((rows) => rows.map((r) => (r.id === id ? { ...r, ...values } : r)));
  }

  protected setQty(id: string, box: HTMLInputElement): void {
    const qty = Math.min(MAX_QTY, Math.max(1, Math.round(Number(box.value)) || 1));
    box.value = String(qty);
    this.change(id, { qty });
  }

  protected onPage(e: PageEvent): void {
    this.page.set(e.pageIndex);
    this.perPage.set(e.pageSize);
  }
}
