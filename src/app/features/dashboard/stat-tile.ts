import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { Badge } from './dashboard.charts';

/** Dashboard figure tile: tinted icon, status badge, label, big number, one-line note. */
@Component({
  selector: 'app-stat-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, MatIconModule],
  template: `
    <article class="tile" [attr.data-tone]="tone()">
      <div class="tile__top">
        <span class="tile__icon" aria-hidden="true">
          <mat-icon fontSet="material-symbols-rounded">{{ icon() }}</mat-icon>
        </span>
        @if (badge(); as b) {
          <span class="badge" [attr.data-tone]="b.tone">{{ b.label }}</span>
        }
      </div>
      <h2 class="tile__label">{{ label() }}</h2>
      <p class="tile__value">{{ value() | number }}</p>
      @if (hint()) {
        <p class="tile__hint">{{ hint() }}</p>
      }
    </article>
  `,
  styleUrl: './dashboard-badges.scss',
  styles: `
    :host {
      display: block;
    }
    .tile {
      height: 100%;
      padding: 20px;
      border-radius: 12px;
      background: var(--mat-sys-surface);
      border: 1px solid var(--mat-sys-outline-variant);
    }
    .tile__top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 14px;
    }
    .tile__icon {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 8px;
      background: color-mix(in srgb, var(--tone) 14%, transparent);
      color: var(--tone);
    }
    .tile__icon mat-icon {
      width: 20px;
      height: 20px;
      font-size: 20px;
    }
    .tile__label {
      margin: 0;
      font: 500 13px/18px var(--app-font);
      color: var(--mat-sys-on-surface-variant);
    }
    .tile__value {
      margin: 6px 0 0;
      font: 700 28px/34px var(--app-font);
      font-variant-numeric: tabular-nums;
    }
    .tile__hint {
      margin: 6px 0 0;
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .tile[data-tone='due'] {
      --tone: var(--status-due);
    }
    .tile[data-tone='overdue'] {
      --tone: var(--status-overdue);
    }
    .tile[data-tone='info'] {
      --tone: var(--mat-sys-primary);
    }
  `,
})
export class StatTile {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  readonly icon = input.required<string>();
  /** Colour of the icon square. */
  readonly tone = input<'due' | 'overdue' | 'info'>('info');
  readonly badge = input<Badge | null>(null);
  readonly hint = input<string>();
}
