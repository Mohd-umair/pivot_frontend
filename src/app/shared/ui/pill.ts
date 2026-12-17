import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Colour family of a pill, banner or status text. Always shown with words. */
export type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

/**
 * The one small status label used everywhere (Active, Missing, Not tracked,
 * Primary, Current, Incomplete...). Words carry the meaning; colour only helps.
 *
 *   <app-pill tone="danger">Missing</app-pill>
 *   <app-pill tone="success" dot>Active</app-pill>
 */
@Component({
  selector: 'app-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-tone]': 'tone()', '[class.pill--dot]': 'dot()' },
  template: `
    @if (dot()) {
      <span class="dot" aria-hidden="true"></span>
    }
    <ng-content />
  `,
  styles: `
    :host {
      --c: var(--tone-neutral);
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 22px;
      padding: 0 8px;
      border-radius: 999px;
      font: 600 12px/1 var(--app-font);
      white-space: nowrap;
      vertical-align: middle;
      color: var(--c);
      background: color-mix(in srgb, var(--c) 13%, transparent);
    }
    :host([data-tone='success']) {
      --c: var(--tone-success);
    }
    :host([data-tone='warning']) {
      --c: var(--tone-warning);
    }
    :host([data-tone='danger']) {
      --c: var(--tone-danger);
    }
    :host([data-tone='info']) {
      --c: var(--tone-info);
    }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
    }
  `,
})
export class Pill {
  readonly tone = input<Tone>('neutral');
  /** A dot before the words (for a state such as Active). */
  readonly dot = input(false, { transform: (v: boolean | '') => v !== false });
}
