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
import { confirmAction } from '../../shared/ui/confirm.dialog';
import { displayDate } from '../../shared/util/dates';
import { QrGateway } from './qr.gateway';
import { HelmetTag, OldTagState } from './qr.models';

/** Helmet tag line on the profile: code, dates, and issue / new code / revoke for qr.manage holders. */
@Component({
  selector: 'app-helmet-tag-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  template: `
    @if (tag(); as t) {
      <a class="mono code" [routerLink]="['/s', t.code]" matTooltip="Open the scan card">{{
        t.code
      }}</a>
      <span class="muted">
        issued {{ date(t.issued_at) }} ·
        {{ t.printed_at ? 'printed ' + date(t.printed_at) : 'not printed' }}
      </span>
    } @else {
      <span class="muted">No tag</span>
    }
    @if (canManage()) {
      <button
        mat-icon-button
        type="button"
        [matMenuTriggerFor]="menu"
        [disabled]="busy()"
        aria-label="Helmet tag actions"
      >
        <mat-icon>more_horiz</mat-icon>
      </button>
      <mat-menu #menu="matMenu">
        @if (tag()) {
          <button mat-menu-item type="button" (click)="issue('lost')">
            <mat-icon aria-hidden="true">autorenew</mat-icon>New code (helmet lost)
          </button>
          <button mat-menu-item type="button" (click)="issue('revoked')">
            <mat-icon aria-hidden="true">sync_lock</mat-icon>New code (revoke old)
          </button>
          <button mat-menu-item type="button" (click)="revoke()">
            <mat-icon aria-hidden="true">block</mat-icon>Revoke tag
          </button>
        } @else {
          <button mat-menu-item type="button" (click)="issue()">
            <mat-icon aria-hidden="true">qr_code_2</mat-icon>Issue tag
          </button>
        }
        <a mat-menu-item routerLink="/qr">
          <mat-icon aria-hidden="true">print</mat-icon>Print stickers…
        </a>
      </mat-menu>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      column-gap: 8px;
    }
    .code {
      color: inherit;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
    .mono {
      font-family: var(--app-mono);
    }
  `,
})
export class HelmetTagField {
  private readonly gateway = inject(QrGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly employeeId = input.required<string>();
  readonly employeeName = input.required<string>();
  readonly tag = input<HelmetTag | null>(null);
  readonly canManage = input(false);
  /** The tag changed: the parent reloads the employee. */
  readonly changed = output();

  protected readonly busy = signal(false);
  protected readonly date = displayDate;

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
