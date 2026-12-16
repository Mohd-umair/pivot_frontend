import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { SCREENING_RESULT_LABELS, ScreeningResult } from '../medical.models';

const META: Record<ScreeningResult, { icon: string; tone: string }> = {
  fit: { icon: 'check_circle', tone: 'valid' },
  fit_with_restrictions: { icon: 'warning', tone: 'due' },
  unfit: { icon: 'block', tone: 'overdue' },
};

/** Fitness result: ALWAYS icon + label, using the status colours. */
@Component({
  selector: 'app-screening-result',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <span class="pill" [attr.data-tone]="meta().tone">
      <mat-icon aria-hidden="true">{{ meta().icon }}</mat-icon>
      {{ label() }}
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 10px 2px 6px;
      border-radius: 999px;
      font: 500 12px/20px var(--app-font);
      white-space: nowrap;
      color: var(--c);
      background: color-mix(in srgb, var(--c) 12%, transparent);
    }
    mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
    [data-tone='valid'] {
      --c: var(--status-valid);
    }
    [data-tone='due'] {
      --c: var(--status-due);
    }
    [data-tone='overdue'] {
      --c: var(--status-overdue);
    }
  `,
})
export class ScreeningResultPill {
  readonly result = input.required<ScreeningResult>();
  protected readonly meta = computed(() => META[this.result()]);
  protected readonly label = computed(() => SCREENING_RESULT_LABELS[this.result()]);
}
