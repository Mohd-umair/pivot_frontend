import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

export interface Crumb {
  readonly label: string;
  /** Router link; the last crumb (this page) has none. */
  readonly link?: string | readonly unknown[];
}

/**
 * "← Employees / Mukh Lal Ram Singh": a back arrow on the first link, then
 * the trail. The last crumb is the current page.
 */
@Component({
  selector: 'app-breadcrumb',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, RouterLink],
  template: `
    <nav aria-label="Breadcrumb">
      <ol>
        @for (c of items(); track $index; let first = $first; let last = $last) {
          <li>
            @if (c.link && !last) {
              <a [routerLink]="c.link">
                @if (first) {
                  <mat-icon aria-hidden="true">arrow_back</mat-icon>
                }
                {{ c.label }}
              </a>
            } @else {
              <span [attr.aria-current]="last ? 'page' : null">{{ c.label }}</span>
            }
          </li>
        }
      </ol>
    </nav>
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 16px;
    }
    ol {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 13px;
    }
    li + li::before {
      content: '/';
      margin: 0 8px;
      color: var(--app-label);
    }
    a {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--app-link);
      font-weight: 500;
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
    mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
  `,
})
export class Breadcrumb {
  readonly items = input.required<readonly Crumb[]>();
}
