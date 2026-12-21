import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { ApiUrl } from '../http/api-url';
import { AppNotification, NotificationPage } from './notifications.models';

/** Abstraction over the bell API (tests can supply another). */
export abstract class NotificationsGateway {
  /** Newest first, `perPage` at a time. */
  abstract list(page: number, perPage?: number): Observable<NotificationPage>;
  abstract unreadCount(): Observable<number>;
  abstract markRead(id: string): Observable<AppNotification>;
  abstract markAllRead(): Observable<void>;
}

interface ListResponse {
  readonly data: AppNotification[];
  readonly meta: {
    readonly unread_count: number;
    readonly current_page: number;
    readonly last_page: number;
  };
}

@Injectable()
export class HttpNotificationsGateway extends NotificationsGateway {
  private readonly http = inject(HttpClient);
  private readonly url = inject(ApiUrl);

  list(page: number, perPage = 20): Observable<NotificationPage> {
    return this.http
      .get<ListResponse>(this.url.to('me/notifications'), {
        params: { page: String(page), per_page: String(perPage) },
      })
      .pipe(
        map((res) => ({
          items: res.data,
          unreadCount: res.meta.unread_count,
          hasMore: res.meta.current_page < res.meta.last_page,
        })),
      );
  }

  unreadCount(): Observable<number> {
    return this.http
      .get<{ data: { unread_count: number } }>(this.url.to('me/notifications/unread-count'))
      .pipe(map((res) => res.data.unread_count));
  }

  markRead(id: string): Observable<AppNotification> {
    return this.http
      .post<{ data: AppNotification }>(
        this.url.to(`me/notifications/${encodeURIComponent(id)}/read`),
        {},
      )
      .pipe(map((res) => res.data));
  }

  markAllRead(): Observable<void> {
    return this.http.post(this.url.to('me/notifications/read-all'), {}).pipe(map(() => undefined));
  }
}
