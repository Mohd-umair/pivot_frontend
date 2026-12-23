import { Injectable, inject, signal } from '@angular/core';
import { EMPTY, Observable, catchError, switchMap, tap, timer } from 'rxjs';

import { NotificationsGateway } from './notifications.gateway';

/** How often the bell asks for the unread count (alerts come each morning, transfer requests after an attendance update). */
export const BELL_POLL_MS = 5 * 60_000;

/** The number on the bell, shared by the top bar and the alerts dialog. */
@Injectable({ providedIn: 'root' })
export class NotificationCenter {
  private readonly gateway = inject(NotificationsGateway);

  private readonly count = signal(0);
  readonly unread = this.count.asReadonly();

  set(count: number): void {
    this.count.set(Math.max(0, count));
  }

  /** One less unread (an alert was opened). */
  markedOne(): void {
    this.count.update((n) => Math.max(0, n - 1));
  }

  /** Asks now and then every few minutes; subscribe while the top bar is shown. */
  watch(): Observable<number> {
    return timer(0, BELL_POLL_MS).pipe(
      switchMap(() => this.gateway.unreadCount().pipe(catchError(() => EMPTY))),
      tap((n) => this.set(n)),
    );
  }
}
