import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

let nextId = 0;

/**
 * The app's section card: title, an optional status pill, a thin line, and the
 * card's action on the right; the body below. Collapsible cards fold on a click
 * on the header (the parent keeps `open` and wraps heavy bodies in @if, so a
 * folded card loads nothing).
 *
 *   <app-card title="Employment">
 *     <a cardActions mat-stroked-button ...>Edit</a>
 *     <app-field-grid>...</app-field-grid>
 *   </app-card>
 *
 * Slots: [cardStatus] next to the title, [cardActions] on the right.
 * `flush` lets a table run edge to edge under the header; `nested` is a part
 * inside another card (no frame).
 */
@Component({
  selector: 'app-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: {
    '[class.card--flush]': 'flush()',
    '[class.card--nested]': 'nested()',
    '[class.card--folded]': 'collapsible() && !open()',
    '[class.card--has-subtitle]': '!!subtitle()',
  },
  template: `
    <div class="head">
      <h2 class="heading">
        @if (icon(); as i) {
          <mat-icon class="icon" [attr.data-tone]="iconTone()" aria-hidden="true">{{ i }}</mat-icon>
        }
        @if (collapsible()) {
          <button
            type="button"
            class="toggle"
            [attr.aria-expanded]="open()"
            [attr.aria-controls]="bodyId"
            (click)="toggled.emit()"
          >
            {{ title() }}
          </button>
        } @else {
          {{ title() }}
        }
      </h2>
      <div class="status"><ng-content select="[cardStatus]" /></div>
      <span class="rule" aria-hidden="true"></span>
      <div class="actions"><ng-content select="[cardActions]" /></div>
      @if (collapsible()) {
        <mat-icon class="chevron" aria-hidden="true">{{
          open() ? 'expand_less' : 'expand_more'
        }}</mat-icon>
      }
    </div>
    @if (subtitle(); as s) {
      <p class="subtitle">{{ s }}</p>
    }
    @if (!collapsible() || open()) {
      <div class="body" [id]="bodyId">
        <ng-content />
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      border-radius: var(--app-card-radius);
      background: var(--app-card-bg);
      border: 1px solid var(--app-card-border);
      scroll-margin-top: 16px;
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      min-height: 36px;
      padding: var(--app-card-head-pad-y) var(--app-card-pad-x);
      position: relative;
      /* 1px less than the card, so the tint sits inside its border. */
      --head-radius: calc(var(--app-card-radius) - 1px);
      border-radius: var(--head-radius) var(--head-radius) 0 0;
      background: var(--app-card-head-bg);
    }
    :host(.card--has-subtitle) .head {
      padding-bottom: 0;
    }
    :host(.card--folded:not(.card--has-subtitle)) .head {
      border-radius: var(--head-radius);
    }
    :host(.card--folded) .head:hover,
    :host(.card--folded) .head:hover + .subtitle {
      background: var(--app-card-head-bg-hover);
    }
    .heading {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      font: 600 16px/24px var(--app-font);
    }
    .icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .icon[data-tone='danger'] {
      color: var(--tone-danger);
    }
    .icon[data-tone='warning'] {
      color: var(--tone-warning);
    }
    .icon[data-tone='success'] {
      color: var(--tone-success);
    }
    /* The title button stretches over the whole header, so a click anywhere folds it. */
    .toggle::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      cursor: pointer;
    }
    .toggle:focus-visible::after {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: -2px;
    }
    .toggle {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .toggle:focus-visible {
      outline: none;
    }
    .status {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .status:empty {
      display: none;
    }
    .rule {
      flex: 1 1 24px;
      min-width: 24px;
      height: 1px;
      background: var(--app-rule);
    }
    .actions {
      position: relative;
      z-index: 1;
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .actions:empty {
      display: none;
    }
    .chevron {
      color: var(--app-label);
    }
    .subtitle {
      margin: 0;
      padding: 2px var(--app-card-pad-x) var(--app-card-head-pad-y);
      background: var(--app-card-head-bg);
      font-size: 13px;
      color: var(--app-label);
    }
    .body {
      padding: 16px var(--app-card-pad-x) var(--app-card-pad-y);
    }
    :host(.card--flush) .body {
      padding: 0;
    }
    :host(.card--folded) .subtitle {
      border-radius: 0 0 calc(var(--app-card-radius) - 1px) calc(var(--app-card-radius) - 1px);
    }
    .body:empty {
      display: none;
    }
    /* A part inside another card (e.g. Induction inside "Induction & training"):
       same header pattern, no frame, no tint, smaller title. */
    :host(.card--nested) {
      border: 0;
      border-radius: 0;
      background: none;
    }
    :host(.card--nested) .head,
    :host(.card--nested) .subtitle,
    :host(.card--nested.card--folded) .head:hover,
    :host(.card--nested.card--folded) .head:hover + .subtitle {
      padding: 0;
      border-radius: 0;
      background: none;
    }
    :host(.card--nested) .subtitle {
      margin-top: 4px;
    }
    :host(.card--nested) .heading {
      font-size: 15px;
    }
    :host(.card--nested) .body {
      padding: 12px 0 0;
    }
  `,
})
export class Card {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null>(null);
  /** Material symbol before the title (e.g. favorite for "In an emergency"). */
  readonly icon = input<string | null>(null);
  readonly iconTone = input<'danger' | 'warning' | 'success' | null>(null);
  readonly collapsible = input(false, { transform: (v: boolean | '') => v !== false });
  readonly open = input(true);
  /** Body without side padding, for a table that runs edge to edge. */
  readonly flush = input(false, { transform: (v: boolean | '') => v !== false });
  /** A part inside another card: no frame, smaller title. */
  readonly nested = input(false, { transform: (v: boolean | '') => v !== false });
  readonly toggled = output();

  protected readonly bodyId = `app-card-${++nextId}`;
}
