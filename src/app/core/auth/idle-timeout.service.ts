import { DestroyRef, DOCUMENT, Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';

import { APP_CONFIG } from '../config/app-config';
import { AuthService } from './auth.service';

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll'] as const;

/**
 * Signs the user out after `sessionIdleTimeoutMinutes` without activity
 * (30 min on staging/production). Protects shared site-office PCs.
 * The server session has its own lifetime as the real enforcement.
 */
@Injectable({ providedIn: 'root' })
export class IdleTimeoutService {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly doc = inject(DOCUMENT);
  private readonly timeoutMs = inject(APP_CONFIG).sessionIdleTimeoutMinutes * 60_000;

  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastReset = 0;
  private readonly onActivity = (): void => this.reset();

  start(destroyRef: DestroyRef): void {
    for (const event of ACTIVITY_EVENTS) {
      this.doc.addEventListener(event, this.onActivity, { passive: true });
    }
    this.reset(true);
    destroyRef.onDestroy(() => this.stop());
  }

  private stop(): void {
    for (const event of ACTIVITY_EVENTS) {
      this.doc.removeEventListener(event, this.onActivity);
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private reset(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastReset < 5_000) return; // throttle
    this.lastReset = now;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.zone.run(() => this.expire()), this.timeoutMs);
  }

  private expire(): void {
    this.stop();
    this.auth.logout().subscribe(() => {
      void this.router.navigate(['/login'], { queryParams: { reason: 'idle' } });
    });
  }
}
