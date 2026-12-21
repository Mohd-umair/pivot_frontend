import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { NotificationCenter } from '../../../core/notifications/notification-center.service';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import {
  AppNotification,
  NotificationPage,
} from '../../../core/notifications/notifications.models';
import { AlertsDialog } from './alerts.dialog';

const ALERT = (id: string, read: boolean): AppNotification => ({
  id,
  type: 'alert_digest',
  title: `Alerts for P165 · Reem Hills ${id}`,
  read_at: read ? '2026-12-14T08:00:00+04:00' : null,
  created_at: '2026-12-15T07:00:00+04:00',
  content: {
    date: '2026-12-15',
    total: 12,
    sections: [
      {
        event: 'ppe_expiry',
        title: 'PPE expiring or expired',
        note: 'Expiring within the next 30 days, or already expired.',
        total: 12,
        items: [
          {
            employee_no: '29193',
            full_name: 'Ravi Kumar',
            project: null,
            label: 'Safety shoes',
            due_on: '2026-12-17',
            overdue: false,
            status: 'Due soon',
            path: '/employees/01ABC?section=ppe',
          },
        ],
      },
    ],
  },
});

class FakeGateway extends NotificationsGateway {
  readonly read: string[] = [];
  allRead = 0;
  list(): Observable<NotificationPage> {
    return of({ items: [ALERT('a', false), ALERT('b', true)], unreadCount: 1, hasMore: false });
  }
  unreadCount(): Observable<number> {
    return of(1);
  }
  markRead(id: string): Observable<AppNotification> {
    this.read.push(id);
    return of(ALERT(id, true));
  }
  markAllRead(): Observable<void> {
    this.allRead++;
    return of(undefined);
  }
}

async function render() {
  const gateway = new FakeGateway();
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideRouter([]),
      { provide: NotificationsGateway, useValue: gateway },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(AlertsDialog);
  await fixture.whenStable();
  return { fixture, gateway, close, el: fixture.nativeElement as HTMLElement };
}

describe('AlertsDialog', () => {
  it('lists alerts, opens the newest unread one and marks it read', async () => {
    const { el, gateway } = await render();

    const heads = el.querySelectorAll<HTMLButtonElement>('button.head');
    expect(heads).toHaveLength(2);
    expect(heads[0].getAttribute('aria-expanded')).toBe('true');
    expect(heads[1].getAttribute('aria-expanded')).toBe('false');
    expect(el.textContent).toContain('PPE expiring or expired (12)');
    expect(el.textContent).toContain('Showing the first 1 of 12.');
    expect(gateway.read).toEqual(['a']);
    expect(TestBed.inject(NotificationCenter).unread()).toBe(0);
  });

  it("opens the worker's profile from a row", async () => {
    const { el, close } = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    el.querySelector<HTMLButtonElement>('button.row')?.click();

    expect(close).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/employees/01ABC?section=ppe');
  });

  it('marks all as read', async () => {
    const { fixture, el, gateway } = await render();
    TestBed.inject(NotificationCenter).set(3);
    await fixture.whenStable();

    const button = [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Mark all as read',
    );
    button?.click();
    await fixture.whenStable();

    expect(gateway.allRead).toBe(1);
    expect(TestBed.inject(NotificationCenter).unread()).toBe(0);
  });
});
