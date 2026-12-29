import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { ComplianceStatus, StatusPill } from '../../shared/ui/status-pill';
import { displayDate, displayDateTime } from '../../shared/util/dates';
import { QrGateway } from './qr.gateway';
import { ScanResult } from './qr.models';

type ViewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'result'; readonly result: ScanResult };

const STATUSES: readonly string[] = ['valid', 'due_soon', 'overdue', 'missing'];

/**
 * /s/:code: what a phone opens after scanning a helmet. Public and mobile-first:
 * a finder sees name, photo and project; a signed-in user with qr.tags.scan sees
 * the emergency card with tap-to-call. Unknown or revoked codes say so clearly.
 */
@Component({
  selector: 'app-scan-card-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, MatIconModule, MatProgressSpinnerModule, StatusPill],
  templateUrl: './scan-card.page.html',
  styleUrl: './scan-card.page.scss',
})
export class ScanCardPage {
  private readonly gateway = inject(QrGateway);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(AuthService);

  /** Route param: the tag code. */
  readonly code = input.required<string>();

  protected readonly state = signal<ViewState>({ kind: 'loading' });
  protected readonly scannedAt = signal<string | null>(null);
  private readonly attempt = signal(0);

  protected readonly date = displayDate;
  protected readonly dateTime = displayDateTime;

  protected readonly result = computed(() => {
    const s = this.state();
    return s.kind === 'result' ? s.result : null;
  });
  protected readonly card = computed(() => {
    const r = this.result();
    return r?.access === 'full' ? r.employee : null;
  });
  protected readonly limited = computed(() => {
    const r = this.result();
    return r?.access === 'limited' ? r : null;
  });
  protected readonly invalid = computed(() => this.result()?.access === 'invalid');
  protected readonly loginLink = computed(() => ({ returnUrl: `/s/${this.code()}` }));

  constructor() {
    effect(() => {
      const code = this.code();
      this.attempt();
      untracked(() => this.load(code));
    });
  }

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }

  protected tel(phone: string): string {
    return `tel:${phone.replace(/[^\d+]/g, '')}`;
  }

  protected initials(name: string): string {
    const parts = name.trim().split(/\s+/);
    return (
      (parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')
    ).toUpperCase();
  }

  protected compliance(status: string | null): ComplianceStatus {
    return (status && STATUSES.includes(status) ? status : 'missing') as ComplianceStatus;
  }

  private load(code: string): void {
    this.state.set({ kind: 'loading' });
    // Learn whether someone is signed in first (a 401 on /me is fine), then scan once.
    this.auth
      .ensureSession()
      .pipe(
        switchMap(() => this.gateway.scan(code)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.scannedAt.set(new Date().toISOString());
          this.state.set({ kind: 'result', result });
        },
        error: (err: unknown) =>
          this.state.set({
            kind: 'error',
            message:
              err instanceof HttpErrorResponse && err.status === 429
                ? 'Too many scans from this device. Wait a minute and try again.'
                : 'Could not load the card. Check the connection and try again.',
          }),
      });
  }
}
