import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

/**
 * The show/hide eye at the end of a password box:
 *   <input matInput [type]="eye.shown() ? 'text' : 'password'" />
 *   <app-password-eye #eye matSuffix />
 */
@Component({
  selector: 'app-password-eye',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule],
  template: `
    <button
      mat-icon-button
      type="button"
      (click)="shown.set(!shown())"
      [attr.aria-label]="(shown() ? 'Hide ' : 'Show ') + label()"
    >
      <mat-icon fontSet="material-symbols-rounded">{{
        shown() ? 'visibility_off' : 'visibility'
      }}</mat-icon>
    </button>
  `,
})
export class PasswordEye {
  readonly shown = model(false);
  /** Names the box for screen readers when a page has more than one. */
  readonly label = input('password');
}
