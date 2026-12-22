import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { displayDate } from '../../shared/util/dates';
import { AlertGroup, AlertItem, DashboardAlerts } from './dashboard.models';

interface ActionList {
  readonly key: keyof DashboardAlerts;
  /** Title of the highlighted card. */
  readonly title: string;
  /** Label of the one-line summary row. */
  readonly short: string;
  readonly link: string;
  readonly query: Record<string, string>;
  /** Profile section the Review button opens. */
  readonly section: string;
  /** "expires" for documents, "due" for refreshers. */
  readonly dateWord: string;
  /** Induction / certificate lists: only for users who may see them. */
  readonly hse: boolean;
}

/** Most urgent first: the first list with items is highlighted. */
const ACTION_LISTS: readonly ActionList[] = [
  {
    key: 'refresher_overdue',
    title: 'Induction refresher overdue',
    short: 'Refreshers overdue',
    link: '/inductions',
    query: { status: 'overdue' },
    section: 'training',
    dateWord: 'was due',
    hse: true,
  },
  {
    key: 'certificates',
    title: 'Certificates expired or expiring',
    short: 'Certificates expired or expiring',
    link: '/certificates',
    query: {},
    section: 'training',
    dateWord: 'expires',
    hse: true,
  },
  {
    key: 'ids',
    title: 'ID documents expired or expiring',
    short: 'ID documents expired or expiring',
    link: '/employees',
    query: {},
    section: 'documents',
    dateWord: 'expires',
    hse: false,
  },
  {
    key: 'refresher_due_soon',
    title: 'Induction refresher due soon',
    short: 'Refreshers due soon',
    link: '/inductions',
    query: { status: 'due_soon' },
    section: 'training',
    dateWord: 'due',
    hse: true,
  },
];

/** Items shown inside the highlighted card. */
const HIGHLIGHT_ITEMS = 3;

/**
 * Dashboard "needs action": the most urgent kind of item in a highlighted
 * card (with a Review link per worker), then a one-line count for each other
 * kind, ticked when there is nothing to do.
 */
@Component({
  selector: 'app-needs-action',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, RouterLink, MatButtonModule, MatIconModule],
  template: `
    <section class="card" aria-labelledby="action-title">
      <header class="head">
        <div>
          <h2 id="action-title" class="title">Needs action</h2>
          <p class="subtitle">
            {{ total() === null ? 'Loading…' : 'Most urgent first' }}
          </p>
        </div>
        @if (total(); as t) {
          <span class="count" [attr.aria-label]="t + ' items need action'">{{
            t > 99 ? '99+' : t
          }}</span>
        }
      </header>

      @if (total() === 0) {
        <p class="all-clear">
          <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">check_circle</mat-icon
          >Nothing needs action.
        </p>
      }

      @if (top(); as h) {
        <div class="highlight" [attr.data-tone]="h.overdue ? 'overdue' : 'due'">
          <h3 class="highlight__title">{{ h.list.title }}</h3>
          <ul class="people" role="list">
            @for (item of h.items; track $index) {
              <li>
                <span class="avatar" aria-hidden="true">{{ initials(item) }}</span>
                <span class="who">
                  <span class="who__name">{{ item.employee?.full_name ?? item.label }}</span>
                  <span class="who__what">
                    @if (item.employee) {
                      {{ item.label }} ·
                    }
                    {{ h.list.dateWord }} {{ date(item.due_on) }}
                  </span>
                </span>
                @if (item.employee; as e) {
                  <a
                    mat-stroked-button
                    class="review"
                    [routerLink]="['/employees', e.id]"
                    [queryParams]="{ section: h.list.section }"
                    [attr.aria-label]="'Review ' + e.full_name"
                    >Review</a
                  >
                }
              </li>
            }
          </ul>
          @if (h.group.total > h.items.length) {
            <a class="more" [routerLink]="h.list.link" [queryParams]="h.list.query"
              >View all {{ h.group.total | number }} →</a
            >
          }
        </div>
      }

      @if (alerts(); as a) {
        <ul class="rows" role="list">
          @for (l of rest(); track l.key) {
            <li>
              @if (a[l.key].total > 0) {
                <mat-icon class="rows__icon rows__icon--warn" aria-hidden="true">error</mat-icon>
                <a
                  class="rows__label rows__label--link"
                  [routerLink]="l.link"
                  [queryParams]="l.query"
                  >{{ l.short }}</a
                >
              } @else {
                <mat-icon class="rows__icon rows__icon--ok" aria-hidden="true">check</mat-icon>
                <span class="rows__label">{{ l.short }}</span>
              }
              <span class="rows__value">{{ a[l.key].total | number }}</span>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .card {
      padding: 22px 24px;
      border-radius: 12px;
      background: var(--mat-sys-surface);
      border: 1px solid var(--mat-sys-outline-variant);
    }
    .head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin: -22px -24px 16px;
      padding: var(--app-card-head-pad-y) 24px;
      border-radius: 11px 11px 0 0;
      background: var(--app-card-head-bg);
    }
    .title {
      margin: 0;
      font: 600 16px/24px var(--app-font);
    }
    .subtitle {
      margin: 2px 0 0;
      font-size: 13px;
      color: var(--mat-sys-on-surface-variant);
    }
    .count {
      display: grid;
      place-items: center;
      min-width: 24px;
      height: 24px;
      padding: 0 6px;
      border-radius: 999px;
      background: light-dark(#b8560b, #f29900);
      color: light-dark(#fff, #2a1a00);
      font: 700 12px/1 var(--app-font);
    }
    .all-clear {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 8px;
      color: var(--status-valid);
      font-weight: 500;
    }
    .highlight {
      margin-bottom: 12px;
      padding: 14px 16px;
      border-radius: 10px;
      border: 1px solid color-mix(in srgb, var(--tone) 35%, transparent);
      background: color-mix(in srgb, var(--tone) 8%, var(--mat-sys-surface));
    }
    .highlight[data-tone='due'] {
      --tone: var(--status-due);
    }
    .highlight[data-tone='overdue'] {
      --tone: var(--status-overdue);
    }
    .highlight__title {
      margin: 0 0 10px;
      font: 600 13px/18px var(--app-font);
      color: var(--tone);
    }
    .people {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 10px;
    }
    .people li {
      display: grid;
      grid-template-columns: 36px minmax(0, 1fr) auto;
      align-items: center;
      gap: 12px;
    }
    .avatar {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--tone) 22%, var(--mat-sys-surface));
      color: var(--tone);
      font: 700 12px/1 var(--app-font);
    }
    .who {
      display: grid;
      min-width: 0;
    }
    .who__name,
    .who__what {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .who__name {
      font-weight: 600;
    }
    .who__what {
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .review {
      --mat-button-outlined-label-text-color: var(--tone);
      --mat-button-outlined-outline-color: color-mix(in srgb, var(--tone) 50%, transparent);
      --mat-button-outlined-container-height: 32px;
      background: var(--mat-sys-surface);
    }
    .more {
      display: inline-block;
      margin-top: 10px;
      font: 600 13px/18px var(--app-font);
      color: var(--mat-sys-primary);
      text-decoration: none;
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .rows li {
      display: grid;
      grid-template-columns: 20px minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      min-height: 40px;
      font-size: 14px;
    }
    .rows li + li {
      border-top: 1px solid var(--mat-sys-outline-variant);
    }
    .rows__icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .rows__icon--ok {
      color: var(--status-valid);
    }
    .rows__icon--warn {
      color: var(--status-overdue);
    }
    .rows__label {
      color: var(--mat-sys-on-surface-variant);
    }
    .rows__label--link {
      color: var(--mat-sys-on-surface);
      font-weight: 500;
      text-decoration: none;
    }
    .rows__label--link:hover {
      text-decoration: underline;
    }
    .rows__value {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class NeedsAction {
  /** null while loading. */
  readonly alerts = input<DashboardAlerts | null>(null);
  /** False for users who may not see induction and certificates: only ID documents stay. */
  readonly showHse = input(true);

  protected readonly lists = computed(() => ACTION_LISTS.filter((l) => this.showHse() || !l.hse));
  protected readonly date = displayDate;

  protected readonly total = computed(() => {
    const a = this.alerts();
    return a ? this.lists().reduce((sum, l) => sum + a[l.key].total, 0) : null;
  });

  /** The most urgent list that has items. */
  protected readonly top = computed(() => {
    const a = this.alerts();
    if (!a) return null;
    const list = this.lists().find((l) => a[l.key].total > 0 && a[l.key].items.length > 0);
    if (!list) return null;
    const group: AlertGroup = a[list.key];
    const items = group.items.slice(0, HIGHLIGHT_ITEMS);
    return { list, group, items, overdue: items.some((i) => i.status === 'overdue') };
  });

  /** The other lists, one summary row each. */
  protected readonly rest = computed(() => {
    const top = this.top();
    return this.lists().filter((l) => l.key !== top?.list.key);
  });

  protected initials(item: AlertItem): string {
    return (item.employee?.full_name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');
  }
}
