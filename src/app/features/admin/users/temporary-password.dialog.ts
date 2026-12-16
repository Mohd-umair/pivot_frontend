import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

export interface TemporaryPasswordData {
  readonly title: string;
  readonly userName: string;
  readonly email: string;
  readonly password: string;
}

/**
 * Shows a server-issued one-time password exactly once. It is never stored
 * in the app state; closing the dialog discards it. The user must change it
 * at first sign-in.
 */
@Component({
  selector: 'app-temporary-password-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <p class="m-0 mb-3">
        One-time password for <strong>{{ data.userName }}</strong> ({{ data.email }}):
      </p>
      <div class="secret">
        <code aria-label="One-time password">{{ data.password }}</code>
        <button mat-stroked-button type="button" (click)="copy()">
          <mat-icon fontSet="material-symbols-rounded">{{
            copied() ? 'check' : 'content_copy'
          }}</mat-icon>
          {{ copied() ? 'Copied' : 'Copy' }}
        </button>
      </div>
      <p class="note" role="note">
        <mat-icon fontSet="material-symbols-rounded" aria-hidden="true">info</mat-icon>
        <span
          >This is the only time it is shown. Share it privately (not in a group chat). They must
          choose a new password at first sign-in.</span
        >
      </p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button mat-dialog-close cdkFocusInitial>Done</button>
    </mat-dialog-actions>
  `,
  styles: `
    .secret {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 12px 12px 16px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container-high);
    }
    code {
      flex: 1;
      font: 500 18px/24px var(--app-mono);
      letter-spacing: 0.04em;
      user-select: all;
      word-break: break-all;
    }
    .note {
      display: flex;
      gap: 8px;
      margin: 16px 0 0;
      font-size: 13px;
      color: var(--mat-sys-on-surface-variant);
    }
    .note mat-icon {
      flex: none;
      width: 20px;
      height: 20px;
      font-size: 20px;
    }
  `,
})
export class TemporaryPasswordDialog {
  protected readonly data = inject<TemporaryPasswordData>(MAT_DIALOG_DATA);
  protected readonly copied = signal(false);

  protected copy(): void {
    void navigator.clipboard?.writeText(this.data.password).then(() => this.copied.set(true));
  }
}
