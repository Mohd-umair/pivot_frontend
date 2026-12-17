import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { StatusPill } from '../../shared/ui/status-pill';
import { displayDate } from '../../shared/util/dates';
import { DashboardAlerts } from './dashboard.models';

interface ActionList {
  readonly key: keyof DashboardAlerts;
  readonly title: string;
  readonly icon: string;
  readonly link: string;
  readonly query: Record<string, string>;
  /** Profile section the worker link scrolls to. */
  readonly section: string;
  /** Induction / certificate lists: only for users who may see the HSE part. */
  readonly hse: boolean;
}

const ACTION_LISTS: readonly ActionList[] = [
  {
    key: 'refresher_overdue',
    title: 'Induction refresher overdue',
    icon: 'error',
    link: '/inductions',
    query: { status: 'overdue' },
    section: 'training',
    hse: true,
  },
  {
    key: 'refresher_due_soon',
    title: 'Induction refresher due soon',
    icon: 'schedule',
    link: '/inductions',
    query: { status: 'due_soon' },
    section: 'training',
    hse: true,
  },
  {
    key: 'certificates',
    title: 'Certificates expired or expiring',
    icon: 'workspace_premium',
    link: '/certificates',
    query: {},
    section: 'training',
    hse: true,
  },
  {
    key: 'ids',
    title: 'ID documents expired or expiring',
    icon: 'badge',
    link: '/employees',
    query: {},
    section: 'documents',
    hse: false,
  },
];

/** Dashboard "needs action" panel: the most urgent items of each kind, with links to the full lists. */
@Component({
  selector: 'app-needs-action',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, RouterLink, MatIconModule, StatusPill],
  template: `
    <section class="panel" aria-labelledby="action-title">
      <header class="panel__header">
        <div>
          <h2 id="action-title" class="panel__title">Needs action</h2>
          <p class="panel__subtitle">
            @if (total() !== null) {
              {{ total() | number }} items, most urgent first
            } @else {
              Loading…
            }
          </p>
        </div>
      </header>

      @if (total() === 0) {
        <p class="all-clear">
          <mat-icon aria-hidden="true">check_circle</mat-icon>Nothing needs action.
        </p>
      }
      @if (alerts(); as a) {
        @for (l of lists(); track l.key) {
          @if (a[l.key]; as g) {
            @if (g.total > 0) {
              <div class="group">
                <h3 class="group__title">
                  <mat-icon aria-hidden="true">{{ l.icon }}</mat-icon>
                  {{ l.title }}
                  <span class="group__count">{{ g.total | number }}</span>
                </h3>
                <ul class="items" role="list">
                  @for (item of g.items; track $index) {
                    <li>
                      @if (item.employee; as e) {
                        <a
                          class="items__who"
                          [routerLink]="['/employees', e.id]"
                          [queryParams]="{ section: l.section }"
                          >{{ e.full_name }}</a
                        >
                      }
                      <span class="items__what">
                        @if (l.key === 'certificates' || l.key === 'ids') {
                          {{ item.label }} ·
                        }
                        {{ date(item.due_on) }}
                      </span>
                      <app-status-pill [status]="item.status" />
                    </li>
                  }
                </ul>
                @if (g.total > g.items.length) {
                  <a class="group__more" [routerLink]="l.link" [queryParams]="l.query"
                    >View all {{ g.total | number }}</a
                  >
                }
              </div>
            }
          }
        }
      }
    </section>
  `,
  styleUrls: ['../admin/admin.scss'],
  styles: `
    .all-clear {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 8px 0;
      color: var(--mat-sys-on-surface-variant);
    }
    .all-clear mat-icon {
      color: var(--status-valid);
    }
    .group + .group {
      margin-top: 16px;
      padding-top: 16px;
      border-top: 1px solid var(--mat-sys-outline-variant);
    }
    .group__title {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0 0 8px;
      font: 600 13px/20px var(--app-font);
    }
    .group__title mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
      color: var(--mat-sys-on-surface-variant);
    }
    .group__count {
      margin-left: auto;
      padding: 0 8px;
      border-radius: 999px;
      background: var(--mat-sys-surface-container-high);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
    }
    .items {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 4px;
    }
    .items li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
      gap: 8px;
      min-height: 32px;
      font-size: 13px;
    }
    .items__who {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--mat-sys-on-surface);
      font-weight: 500;
      text-decoration: none;
    }
    .items__who:hover {
      text-decoration: underline;
    }
    .items__what {
      color: var(--mat-sys-on-surface-variant);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .group__more {
      display: inline-block;
      margin-top: 6px;
      font-size: 13px;
      font-weight: 500;
      color: var(--mat-sys-primary);
      text-decoration: none;
    }
  `,
})
export class NeedsAction {
  /** null while loading. */
  readonly alerts = input<DashboardAlerts | null>(null);
  /** False for users without hse.view: only the ID documents list stays. */
  readonly showHse = input(true);

  protected readonly lists = computed(() => ACTION_LISTS.filter((l) => this.showHse() || !l.hse));
  protected readonly date = displayDate;
  protected readonly total = computed(() => {
    const a = this.alerts();
    return a ? this.lists().reduce((sum, l) => sum + a[l.key].total, 0) : null;
  });
}
