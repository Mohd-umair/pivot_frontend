import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { HelpButton } from './help/help-button';

/**
 * Page title + optional subtitle, with a slot on the right for the primary action.
 * The (?) help button appears by itself when the route has `data.help`.
 */
@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HelpButton],
  template: `
    <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <div class="flex items-center gap-1">
          <h1 class="m-0 text-2xl font-semibold tracking-tight">{{ title() }}</h1>
          <app-help-button [page]="help()" />
        </div>
        @if (subtitle()) {
          <p class="m-0 mt-1 text-sm opacity-70">{{ subtitle() }}</p>
        }
      </div>
      <div class="flex items-center gap-2"><ng-content /></div>
    </header>
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  /** Help page key; defaults to the route's `data.help`. */
  readonly help = input<string>();
}
