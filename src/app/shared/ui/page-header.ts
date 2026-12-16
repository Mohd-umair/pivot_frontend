import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Page title + optional subtitle, with a slot on the right for the primary action. */
@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="m-0 text-2xl font-semibold tracking-tight">{{ title() }}</h1>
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
}
