import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Marks a field whose value is projected content rather than `value`. */
const PROJECTED = Symbol('projected');

/**
 * One label + value pair: the label small and grey above, the value below.
 * An empty value shows "Not added" in grey. Leave `value` out to project
 * your own content (a pill, a link).
 *
 *   <app-field label="Position" [value]="e.position?.title" />
 *   <app-field label="Status"><app-pill tone="success">Active</app-pill></app-field>
 */
@Component({
  selector: 'app-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.field--wide]': 'wide()' },
  template: `
    <div class="label">{{ label() }}</div>
    <div class="value" [class.value--empty]="empty()" [class.mono]="mono()" [class.pre]="pre()">
      @if (projected()) {
        <ng-content />
      } @else if (empty()) {
        {{ emptyText() }}
      } @else {
        {{ value() }}
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    :host(.field--wide) {
      grid-column: 1 / -1;
    }
    .label {
      font-size: 12px;
      line-height: 16px;
      color: var(--app-label);
    }
    .value {
      margin-top: 3px;
      font-size: 14px;
      line-height: 20px;
      overflow-wrap: anywhere;
    }
    .value--empty {
      color: var(--app-empty);
    }
    .mono {
      font-family: var(--app-mono);
      font-size: 13px;
    }
    .pre {
      white-space: pre-line;
    }
  `,
})
export class Field {
  readonly label = input.required<string>();
  readonly value = input<string | number | null | undefined | typeof PROJECTED>(PROJECTED);
  readonly emptyText = input('Not added');
  /** Span the whole row of the grid. */
  readonly wide = input(false, { transform: (v: boolean | '') => v !== false });
  readonly mono = input(false, { transform: (v: boolean | '') => v !== false });
  /** Keep the line breaks of a long note. */
  readonly pre = input(false, { transform: (v: boolean | '') => v !== false });

  protected readonly projected = computed(() => this.value() === PROJECTED);
  protected readonly empty = computed(() => {
    const v = this.value();
    return v !== PROJECTED && (v === null || v === undefined || v === '');
  });
}

/**
 * Grid of <app-field>s: `cols` columns (3 by default), fewer when the card
 * is narrow (container query, so it follows the card, not the window).
 */
@Component({
  selector: 'app-field-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.--cols]': 'cols()', '[class.one]': 'cols() === 1' },
  template: `<div class="grid"><ng-content /></div>`,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(var(--cols, 3), minmax(0, 1fr));
      gap: 18px 24px;
    }
    @container (max-width: 520px) {
      :host(:not(.one)) .grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @container (max-width: 320px) {
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class FieldGrid {
  readonly cols = input(3);
}
