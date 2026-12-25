import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { initials } from './initials';
import { WorkGroup } from './work-groups';

/**
 * Dashboard card with a user's own work: one or more lists of workers, each
 * with its count, a button per worker and a link to the full page. Used for
 * the Medical worklist and Expiring PPE (work-groups.ts builds the lists).
 */
@Component({
  selector: 'app-work-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, RouterLink, MatButtonModule, MatIconModule],
  template: `
    <section class="card" [attr.aria-label]="title()">
      <header class="head">
        <div>
          <h2 class="title">{{ title() }}</h2>
          <p class="subtitle">{{ subtitle() }}</p>
        </div>
      </header>

      <div class="groups">
        @for (g of groups(); track g.key) {
          <div class="group" [attr.data-tone]="g.tone">
            <div class="group__head">
              <h3 class="group__title">
                {{ g.title }} <span class="group__total">{{ g.total | number }}</span>
              </h3>
              @if (g.total > 0) {
                <a
                  class="more"
                  [routerLink]="g.link"
                  [queryParams]="g.query"
                  [attr.aria-label]="'View all: ' + g.title"
                  >View all →</a
                >
              }
            </div>
            <ul class="people" role="list">
              @for (r of g.rows; track $index) {
                <li>
                  <span class="avatar" aria-hidden="true">{{ initials(r.name) }}</span>
                  <span class="who">
                    <span class="who__name">{{ r.name }}</span>
                    <span class="who__what"
                      >{{ r.what }}
                      @if (r.when) {
                        · <span class="when">{{ r.when }}</span>
                      }
                    </span>
                  </span>
                  <a
                    mat-stroked-button
                    class="review"
                    [routerLink]="r.action.link"
                    [queryParams]="r.action.query"
                    [attr.aria-label]="r.action.label + ': ' + r.name"
                    >{{ r.action.label }}</a
                  >
                </li>
              } @empty {
                <li class="none">
                  <mat-icon aria-hidden="true">check_circle</mat-icon>{{ g.empty }}
                </li>
              }
            </ul>
          </div>
        }
      </div>
    </section>
  `,
  styleUrl: './dashboard-people.scss',
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .groups {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
    }
    @container (max-width: 640px) {
      .groups {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .group[data-tone='due'] {
      --tone: var(--status-due);
    }
    .group[data-tone='overdue'] {
      --tone: var(--status-overdue);
    }
    .group__head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }
    .group__title {
      margin: 0;
      font: 600 13px/18px var(--app-font);
      color: var(--mat-sys-on-surface-variant);
    }
    .group__total {
      margin-left: 6px;
      font: 700 20px/24px var(--app-font);
      font-variant-numeric: tabular-nums;
      color: var(--tone);
    }
    .group .more {
      margin-top: 0;
      white-space: nowrap;
    }
    /* The date is the point of the line: wrap it, never cut it off. */
    .people .who__name,
    .people .who__what {
      white-space: normal;
    }
    .when {
      display: inline-block;
      white-space: nowrap;
    }
    .people .none {
      display: flex;
      gap: 8px;
      color: var(--mat-sys-on-surface-variant);
    }
    .none mat-icon {
      color: var(--status-valid);
    }
  `,
})
export class WorkCard {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly groups = input.required<readonly WorkGroup[]>();

  protected readonly initials = initials;
}
