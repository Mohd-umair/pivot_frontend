import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router } from '@angular/router';

import { NotificationCenter } from '../../../core/notifications/notification-center.service';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import { AlertItem, AppNotification } from '../../../core/notifications/notifications.models';
import { apiErrorMessage } from '../../http/api-error';
import { displayDate } from '../../util/dates';
import { Pill } from '../pill';

/**
 * The bell's list: each morning's alerts for the user, newest first. Opening
 * an alert marks it read; a worker row opens that worker's profile.
 */
@Component({
  selector: 'app-alerts-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatProgressBarModule, Pill],
  template: `
    <h2 mat-dialog-title>Alerts</h2>
    <mat-dialog-content>
      @if (loading() && items().length === 0) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading alerts" />
      }
      @if (error()) {
        <p role="alert" class="error">{{ error() }}</p>
      }
      @if (!loading() && !error() && items().length === 0) {
        <p class="empty">No alerts yet. New alerts come every morning.</p>
      }

      @for (n of items(); track n.id) {
        <section class="alert" [class.alert--new]="!n.read_at">
          <button type="button" class="head" [attr.aria-expanded]="isOpen(n)" (click)="toggle(n)">
            <mat-icon aria-hidden="true">{{ isOpen(n) ? 'expand_less' : 'expand_more' }}</mat-icon>
            <span class="title">{{ n.title }}</span>
            @if (!n.read_at) {
              <app-pill tone="info">New</app-pill>
            }
            <span class="meta">
              {{ date(n.content.date ?? n.created_at) }}
              @if (n.content.total !== undefined) {
                · {{ n.content.total }} {{ n.content.total === 1 ? 'item' : 'items' }}
              }
            </span>
          </button>

          @if (isOpen(n)) {
            @for (s of n.content.sections ?? []; track s.event) {
              <div class="section">
                <h3>{{ s.title }} ({{ s.total }})</h3>
                <p class="note">{{ s.note }}</p>
                <ul>
                  @for (i of s.items; track $index) {
                    <li>
                      <button type="button" class="row" (click)="open(n, i)">
                        <span class="who">
                          <strong>{{ i.full_name }}</strong>
                          <span class="muted">
                            {{ i.employee_no }}
                            @if (i.project) {
                              · {{ i.project }}
                            }
                          </span>
                        </span>
                        <span class="what">{{ i.label }}</span>
                        <span class="when">{{ date(i.due_on) }}</span>
                        <app-pill [tone]="i.overdue ? 'danger' : 'warning'">{{
                          i.status
                        }}</app-pill>
                      </button>
                    </li>
                  }
                </ul>
                @if (s.total > s.items.length) {
                  <p class="note">Showing the first {{ s.items.length }} of {{ s.total }}.</p>
                }
              </div>
            }
          }
        </section>
      }

      @if (hasMore()) {
        <button mat-button type="button" class="more" [disabled]="loading()" (click)="loadMore()">
          Show older alerts
        </button>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="center.unread() === 0" (click)="markAll()">
        Mark all as read
      </button>
      <button mat-flat-button type="button" mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .alert {
      border-top: 1px solid var(--mat-sys-outline-variant);
      padding: 4px 0;
    }
    .alert--new .title {
      font-weight: 700;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 10px 4px;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      flex-wrap: wrap;
    }
    .head:hover,
    .row:hover {
      background: var(--mat-sys-surface-container-high);
    }
    .title {
      font: var(--mat-sys-title-small);
    }
    .meta,
    .muted,
    .note,
    .empty {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .meta {
      margin-left: auto;
    }
    .section {
      padding: 4px 4px 12px 36px;
    }
    h3 {
      margin: 8px 0 0;
      font: var(--mat-sys-label-large);
    }
    .note {
      margin: 2px 0 6px;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) auto auto;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 6px 4px;
      border: 0;
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      background: transparent;
      color: inherit;
      font: var(--mat-sys-body-medium);
      text-align: left;
      cursor: pointer;
    }
    .who {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .when {
      white-space: nowrap;
    }
    .more {
      margin-top: 8px;
    }
    .error {
      color: var(--mat-sys-error);
    }
    @media (max-width: 600px) {
      .section {
        padding-left: 4px;
      }
      .row {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .what {
        grid-column: 1;
      }
    }
  `,
})
export class AlertsDialog {
  private readonly gateway = inject(NotificationsGateway);
  private readonly router = inject(Router);
  private readonly ref = inject(MatDialogRef<AlertsDialog>);
  protected readonly center = inject(NotificationCenter);

  protected readonly items = signal<readonly AppNotification[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly hasMore = signal(false);
  private readonly page = signal(0);
  private readonly openIds = signal<ReadonlySet<string>>(new Set());

  protected readonly date = displayDate;

  private readonly firstUnread = computed(() => this.items().find((n) => !n.read_at)?.id ?? null);

  constructor() {
    this.loadMore();
  }

  protected isOpen(n: AppNotification): boolean {
    return this.openIds().has(n.id);
  }

  protected loadMore(): void {
    this.loading.set(true);
    this.error.set('');
    const next = this.page() + 1;
    this.gateway.list(next).subscribe({
      next: (page) => {
        this.page.set(next);
        this.items.update((list) => [...list, ...page.items]);
        this.hasMore.set(page.hasMore);
        this.center.set(page.unreadCount);
        this.loading.set(false);
        // Open the newest unread alert straight away.
        const first = this.firstUnread();
        if (next === 1 && first) {
          const n = this.items().find((x) => x.id === first);
          if (n) this.toggle(n);
        }
      },
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not load your alerts.'));
        this.loading.set(false);
      },
    });
  }

  protected toggle(n: AppNotification): void {
    this.openIds.update((ids) => {
      const next = new Set(ids);
      if (next.has(n.id)) next.delete(n.id);
      else next.add(n.id);
      return next;
    });
    if (!n.read_at) this.markRead(n);
  }

  protected open(n: AppNotification, item: AlertItem): void {
    if (!n.read_at) this.markRead(n);
    this.ref.close();
    void this.router.navigateByUrl(item.path);
  }

  protected markAll(): void {
    this.gateway.markAllRead().subscribe({
      next: () => {
        const now = new Date().toISOString();
        this.items.update((list) => list.map((n) => (n.read_at ? n : { ...n, read_at: now })));
        this.center.set(0);
      },
      error: (err: unknown) =>
        this.error.set(apiErrorMessage(err, 'Could not mark the alerts as read.')),
    });
  }

  private markRead(n: AppNotification): void {
    const now = new Date().toISOString();
    this.items.update((list) => list.map((x) => (x.id === n.id ? { ...x, read_at: now } : x)));
    this.center.markedOne();
    this.gateway.markRead(n.id).subscribe({ error: () => undefined });
  }

  static open(dialog: MatDialog): void {
    dialog.open(AlertsDialog, { width: '760px', maxWidth: '95vw', autoFocus: 'dialog' });
  }
}
