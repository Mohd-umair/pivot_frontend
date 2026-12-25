import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { displayDate } from '../../shared/util/dates';
import { AlertGroup, DashboardAlerts } from './dashboard.models';
import { initials } from './initials';

interface ActionList {
  readonly key: 'refresher_overdue' | 'refresher_due_soon' | 'certificates' | 'ids';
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
  },
  {
    key: 'certificates',
    title: 'Certificates expired or expiring',
    short: 'Certificates expired or expiring',
    link: '/certificates',
    query: {},
    section: 'training',
    dateWord: 'expires',
  },
  {
    key: 'ids',
    title: 'ID documents expired or expiring',
    short: 'ID documents expired or expiring',
    link: '/employees',
    query: {},
    section: 'documents',
    dateWord: 'expires',
  },
  {
    key: 'refresher_due_soon',
    title: 'Induction refresher due soon',
    short: 'Refreshers due soon',
    link: '/inductions',
    query: { status: 'due_soon' },
    section: 'training',
    dateWord: 'due',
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
                <span class="avatar" aria-hidden="true">{{
                  initials(item.employee?.full_name)
                }}</span>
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

      @if (rest().length > 0) {
        <ul class="rows" role="list">
          @for (l of rest(); track l.list.key) {
            <li>
              @if (l.group.total > 0) {
                <mat-icon class="rows__icon rows__icon--warn" aria-hidden="true">error</mat-icon>
                <a
                  class="rows__label rows__label--link"
                  [routerLink]="l.list.link"
                  [queryParams]="l.list.query"
                  >{{ l.list.short }}</a
                >
              } @else {
                <mat-icon class="rows__icon rows__icon--ok" aria-hidden="true">check</mat-icon>
                <span class="rows__label">{{ l.list.short }}</span>
              }
              <span class="rows__value">{{ l.group.total | number }}</span>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styleUrl: './dashboard-people.scss',
  styles: `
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

  /** The lists this user may see (the API sends null for the others), with their items. */
  private readonly lists = computed(() => {
    const a = this.alerts();
    if (!a) return null;
    return ACTION_LISTS.flatMap((list) => {
      const group: AlertGroup | null = a[list.key];
      return group ? [{ list, group }] : [];
    });
  });
  protected readonly date = displayDate;

  protected readonly total = computed(
    () => this.lists()?.reduce((sum, l) => sum + l.group.total, 0) ?? null,
  );

  /** The most urgent list that has items. */
  protected readonly top = computed(() => {
    const top = this.lists()?.find((l) => l.group.total > 0 && l.group.items.length > 0);
    if (!top) return null;
    const items = top.group.items.slice(0, HIGHLIGHT_ITEMS);
    return { ...top, items, overdue: items.some((i) => i.status === 'overdue') };
  });

  /** The other lists, one summary row each. */
  protected readonly rest = computed(() =>
    (this.lists() ?? []).filter((l) => l.list.key !== this.top()?.list.key),
  );

  protected readonly initials = initials;
}
