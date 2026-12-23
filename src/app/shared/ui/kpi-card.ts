import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export type KpiTone = 'neutral' | 'valid' | 'due' | 'overdue' | 'missing';

/**
 * One headline number. `value` null means "not available yet" and is shown
 * as a dash with a note, never as a misleading 0.
 */
@Component({
  selector: 'app-kpi-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, DecimalPipe],
  template: `
    <article class="kpi" [attr.data-tone]="tone()">
      <div class="kpi__icon" aria-hidden="true">
        <mat-icon fontSet="material-symbols-rounded">{{ icon() }}</mat-icon>
      </div>
      <div class="min-w-0">
        <h2 class="kpi__label">{{ label() }}</h2>
        @if (value() === null) {
          <p class="kpi__value kpi__value--na">—</p>
          <p class="kpi__hint">{{ unavailableHint() }}</p>
        } @else {
          <p class="kpi__value">{{ value() | number }}{{ suffix() }}</p>
          @if (hint()) {
            <p class="kpi__hint">{{ hint() }}</p>
          }
        }
      </div>
    </article>
  `,
  styles: `
    .kpi {
      display: flex;
      gap: 16px;
      align-items: flex-start;
      padding: 12px 16px;
      border-radius: 8px;
      background: var(--mat-sys-surface);
      border: 1px solid var(--mat-sys-outline-variant);
      height: 100%;
    }
    .kpi__icon {
      display: grid;
      place-items: center;
      flex: none;
      width: 44px;
      height: 44px;
      border-radius: 8px;
      background: var(--tone-bg);
      color: var(--tone-fg);
    }
    .kpi__label {
      margin: 0;
      font: 500 13px/18px var(--app-font);
      color: var(--mat-sys-on-surface-variant);
    }
    .kpi__value {
      margin: 4px 0 0;
      font: 600 28px/34px var(--app-font);
      font-variant-numeric: tabular-nums;
    }
    .kpi__value--na {
      color: var(--mat-sys-on-surface-variant);
    }
    .kpi__hint {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    [data-tone='neutral'] {
      --tone-bg: var(--mat-sys-primary-container);
      --tone-fg: var(--mat-sys-on-primary-container);
    }
    [data-tone='valid'] {
      --tone-bg: color-mix(in srgb, var(--status-valid) 14%, transparent);
      --tone-fg: var(--status-valid);
    }
    [data-tone='due'] {
      --tone-bg: color-mix(in srgb, var(--status-due) 16%, transparent);
      --tone-fg: var(--status-due);
    }
    [data-tone='overdue'] {
      --tone-bg: color-mix(in srgb, var(--status-overdue) 14%, transparent);
      --tone-fg: var(--status-overdue);
    }
    [data-tone='missing'] {
      --tone-bg: color-mix(in srgb, var(--status-missing) 16%, transparent);
      --tone-fg: var(--status-missing);
    }
  `,
})
export class KpiCard {
  readonly label = input.required<string>();
  readonly value = input.required<number | null>();
  readonly icon = input('insights');
  readonly tone = input<KpiTone>('neutral');
  readonly suffix = input('');
  readonly hint = input<string>();
  readonly unavailableHint = input('Available after the HSE module');
}
