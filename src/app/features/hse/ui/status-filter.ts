import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export interface StatusFilterOption {
  /** null = all. */
  readonly value: string | null;
  readonly label: string;
  readonly icon: string;
  /** valid | due | overdue | missing | neutral: colours the icon only; the label carries meaning. */
  readonly tone: string;
  readonly count: number | null;
}

export const COMPLIANCE_FILTERS: readonly Omit<StatusFilterOption, 'count'>[] = [
  { value: null, label: 'All', icon: 'list', tone: 'neutral' },
  { value: 'overdue', label: 'Overdue', icon: 'error', tone: 'overdue' },
  { value: 'due_soon', label: 'Due soon', icon: 'schedule', tone: 'due' },
  { value: 'valid', label: 'Valid', icon: 'check_circle', tone: 'valid' },
  { value: 'missing', label: 'Missing', icon: 'help', tone: 'missing' },
];

/** Status tabs over a register: icon + label + count, never colour alone. */
@Component({
  selector: 'app-status-filter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, DecimalPipe],
  template: `
    <div class="tabs" role="tablist" [attr.aria-label]="label()">
      @for (o of options(); track o.value) {
        <button
          type="button"
          role="tab"
          class="tab"
          [attr.data-tone]="o.tone"
          [attr.aria-selected]="value() === o.value"
          [class.tab--active]="value() === o.value"
          (click)="value.set(o.value)"
        >
          <mat-icon aria-hidden="true">{{ o.icon }}</mat-icon>
          <span>{{ o.label }}</span>
          @if (o.count !== null) {
            <span class="count">{{ o.count | number }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      flex: 1 1 100%;
    }
    .tabs {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px;
    }
    .tab {
      display: grid;
      grid-template-columns: auto 1fr;
      align-items: center;
      gap: 4px 8px;
      padding: 12px 16px;
      text-align: left;
      border-radius: 8px;
      border: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface);
      color: var(--mat-sys-on-surface);
      font: 500 13px/20px var(--app-font);
      cursor: pointer;
    }
    .tab:hover {
      background: var(--mat-sys-surface-container);
    }
    .tab:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: 2px;
    }
    .tab--active {
      border-color: var(--mat-sys-primary);
      background: var(--mat-sys-secondary-container);
      color: var(--mat-sys-on-secondary-container);
    }
    mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
      color: var(--tone);
    }
    .count {
      grid-column: 1 / -1;
      font: 600 28px/34px var(--app-font);
      font-variant-numeric: tabular-nums;
    }
    [data-tone='neutral'] {
      --tone: var(--mat-sys-on-surface-variant);
    }
    [data-tone='valid'] {
      --tone: var(--status-valid);
    }
    [data-tone='due'] {
      --tone: var(--status-due);
    }
    [data-tone='overdue'] {
      --tone: var(--status-overdue);
    }
    [data-tone='missing'] {
      --tone: var(--status-missing);
    }
  `,
})
export class StatusFilter {
  readonly options = input.required<readonly StatusFilterOption[]>();
  readonly label = input('Filter by status');
  readonly value = model<string | null>(null);
}
