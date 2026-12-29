import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { KpiCard, KpiTone } from './kpi-card';

export interface CountCard {
  readonly label: string;
  /** null = not loaded yet, shown as a dash. */
  readonly value: number | null;
  readonly icon: string;
  readonly tone?: KpiTone;
  /** Text after the number, for example ' AED'. */
  readonly suffix?: string;
}

/** The row of number cards under a page title. The numbers follow the page's filters. */
@Component({
  selector: 'app-count-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCard],
  template: `
    <section class="cards" [class.wide]="wide()" aria-label="Numbers for the current filters">
      @for (c of cards(); track c.label) {
        <app-kpi-card
          [label]="c.label"
          [value]="c.value"
          [icon]="c.icon"
          [suffix]="c.suffix ?? ''"
          [tone]="c.tone ?? 'neutral'"
          unavailableHint=""
        />
      }
    </section>
  `,
  styles: `
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
      margin-bottom: 16px;
    }
    /* A number of five digits needs more room. */
    .wide {
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    }
    /* One card alone keeps a card's size instead of filling the row. */
    .cards > :only-child {
      max-width: 260px;
    }
  `,
})
export class CountCards {
  readonly cards = input.required<readonly CountCard[]>();
  protected readonly wide = computed(() => this.cards().some((c) => (c.value ?? 0) >= 10_000));
}
