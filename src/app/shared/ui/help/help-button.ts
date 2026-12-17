import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute } from '@angular/router';

import { PageHelpDialog } from './page-help.dialog';

/**
 * The (?) button that opens this page's help. The page is found from the
 * route's `data.help` key (a page in the backend's config/help.php), or
 * from the `page` input. No key = no button.
 */
@Component({
  selector: 'app-help-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    @if (key(); as k) {
      <button
        mat-icon-button
        type="button"
        (click)="open(k)"
        aria-label="Help: what can I do on this page?"
        matTooltip="What can I do here?"
      >
        <mat-icon fontSet="material-symbols-rounded">help</mat-icon>
      </button>
    }
  `,
})
export class HelpButton {
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute, { optional: true });

  /** Overrides the route's `data.help`. */
  readonly page = input<string>();

  protected readonly key = computed(() => this.page() ?? routeHelpKey(this.route));

  protected open(key: string): void {
    PageHelpDialog.open(this.dialog, key);
  }
}

/** The nearest `data.help` on this route or its parents. */
export function routeHelpKey(route: ActivatedRoute | null): string | null {
  for (let r = route?.snapshot ?? null; r; r = r.parent) {
    const key: unknown = r.data['help'];
    if (typeof key === 'string' && key) return key;
  }
  return null;
}
