import { Clipboard } from '@angular/cdk/clipboard';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { Observable, filter, switchMap } from 'rxjs';

import { apiErrorMessage } from '../../shared/http/api-error';
import { Card } from '../../shared/ui/card';
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { Pill } from '../../shared/ui/pill';
import { displayDate } from '../../shared/util/dates';
import { QrGateway } from './qr.gateway';
import { HelmetTag, OldTagState } from './qr.models';

/**
 * Helmet tag card on the profile: the code (copy, open the scan card), when it
 * was issued, whether the sticker is printed, and the buttons
 * the user may use: print, issue or new code, revoke.
 */
@Component({
  selector: 'app-helmet-tag-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    Pill,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
  ],
  template: `
    <app-card title="Helmet tag">
      <ng-container ngProjectAs="[cardActions]">
        @if (canPrint() && tag()) {
          <a mat-stroked-button routerLink="/qr-stickers">
            <mat-icon>print</mat-icon>
            Print tag
          </a>
        }
        @if (canIssue() || (canRevoke() && tag())) {
          <button
            mat-icon-button
            type="button"
            [matMenuTriggerFor]="menu"
            [disabled]="busy()"
            aria-label="Helmet tag actions"
          >
            <mat-icon>more_vert</mat-icon>
          </button>
          <mat-menu #menu="matMenu" xPosition="before">
            @if (tag()) {
              @if (canIssue()) {
                <button mat-menu-item type="button" (click)="issue('lost')">
                  <mat-icon aria-hidden="true">autorenew</mat-icon>New code (helmet lost)
                </button>
                <button mat-menu-item type="button" (click)="issue('revoked')">
                  <mat-icon aria-hidden="true">sync_lock</mat-icon>New code (revoke old)
                </button>
              }
              @if (canRevoke()) {
                <button mat-menu-item type="button" (click)="revoke()">
                  <mat-icon aria-hidden="true">block</mat-icon>Revoke tag
                </button>
              }
            } @else {
              <button mat-menu-item type="button" (click)="issue()">
                <mat-icon aria-hidden="true">qr_code_2</mat-icon>Issue tag
              </button>
            }
          </mat-menu>
        }
      </ng-container>

      @if (tag(); as t) {
        <div class="code-box">
          <a class="code" [routerLink]="['/s', t.code]" matTooltip="Open the scan card">{{
            t.code
          }}</a>
          <button
            mat-icon-button
            type="button"
            (click)="copy(t.code)"
            aria-label="Copy tag code"
            matTooltip="Copy"
          >
            <mat-icon>content_copy</mat-icon>
          </button>
        </div>
        <div class="foot">
          <span class="muted">Issued {{ date(t.issued_at) || '—' }}</span>
          @if (t.printed_at) {
            <app-pill tone="success">Printed {{ date(t.printed_at) }}</app-pill>
          } @else {
            <app-pill tone="warning">Not printed</app-pill>
          }
        </div>
      } @else {
        <p class="none">No tag issued yet.</p>
        @if (canIssue()) {
          <button mat-stroked-button type="button" [disabled]="busy()" (click)="issue()">
            <mat-icon>qr_code_2</mat-icon>
            Issue tag
          </button>
        }
      }
    </app-card>
  `,
  styles: `
    :host {
      display: block;
    }
    .code-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 6px 6px 14px;
      border: 1px solid var(--app-rule);
      border-radius: 8px;
      background: var(--mat-sys-surface-container-low);
    }
    .code {
      min-width: 0;
      overflow-wrap: anywhere;
      font: 600 13px/20px var(--app-mono);
      color: inherit;
      text-decoration: none;
    }
    .code:hover {
      text-decoration: underline;
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 14px;
      font-size: 13px;
    }
    .muted {
      color: var(--app-label);
    }
    .none {
      margin: 0 0 12px;
      color: var(--app-empty);
    }
  `,
})
export class HelmetTagCard {
  private readonly gateway = inject(QrGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly clipboard = inject(Clipboard);

  readonly employeeId = input.required<string>();
  readonly employeeName = input.required<string>();
  readonly tag = input<HelmetTag | null>(null);
  readonly canIssue = input(false);
  readonly canRevoke = input(false);
  readonly canPrint = input(false);
  /** The tag changed: the parent reloads the employee. */
  readonly changed = output();

  protected readonly busy = signal(false);
  protected readonly date = displayDate;

  protected copy(code: string): void {
    const ok = this.clipboard.copy(code);
    this.snackBar.open(ok ? 'Tag code copied' : 'Could not copy the code', undefined, {
      duration: 2500,
    });
  }

  protected issue(oldTag?: OldTagState): void {
    const replacing = this.tag() !== null;
    this.run(
      {
        title: replacing ? 'New QR code' : 'Issue tag',
        message: replacing
          ? `${this.employeeName()} gets a new QR code; the current sticker stops working immediately. Print and stick the new one.`
          : `Issue a helmet QR tag for ${this.employeeName()}?`,
        confirmLabel: replacing ? 'Replace code' : 'Issue',
        destructive: replacing,
      },
      () => this.gateway.issue(this.employeeId(), oldTag),
      replacing ? 'New code issued. Print a new sticker.' : 'Tag issued.',
    );
  }

  protected revoke(): void {
    this.run(
      {
        title: 'Revoke tag',
        message: `The sticker on ${this.employeeName()}'s helmet will show "invalid tag" from now on.`,
        confirmLabel: 'Revoke',
        destructive: true,
      },
      () => this.gateway.revoke(this.employeeId()),
      'Tag revoked.',
    );
  }

  private run(
    confirm: { title: string; message: string; confirmLabel: string; destructive: boolean },
    action: () => Observable<unknown>,
    done: string,
  ): void {
    confirmAction(this.dialog, confirm)
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.busy.set(true);
          return action();
        }),
      )
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.snackBar.open(done, 'OK', { duration: 4000 });
          this.changed.emit();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.snackBar.open(apiErrorMessage(err, 'Could not change the tag.'), 'OK', {
            duration: 6000,
          });
        },
      });
  }
}
