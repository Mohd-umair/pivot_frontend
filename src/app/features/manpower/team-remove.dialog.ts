import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatRadioModule } from '@angular/material/radio';

export interface TeamRemoveData {
  readonly count: number;
  /** Someone of them is chosen for later days too. */
  readonly hasLater: boolean;
}

/** Closes with true = this and later days, false = this day only, undefined = cancelled. */
@Component({
  selector: 'app-team-remove-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, MatRadioModule],
  template: `
    <h2 mat-dialog-title>
      Remove {{ data.count }} {{ data.count === 1 ? 'worker' : 'workers' }} from your team?
    </h2>
    <mat-dialog-content>
      @if (data.hasLater) {
        <mat-radio-group
          class="flex flex-col"
          aria-label="Which days"
          [value]="later()"
          (change)="later.set($event.value)"
        >
          <mat-radio-button [value]="false">This day only</mat-radio-button>
          <mat-radio-button [value]="true">This day and later days</mat-radio-button>
        </mat-radio-group>
      } @else {
        <p class="m-0">Another foreman can choose them then.</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancel</button>
      <button mat-flat-button type="button" [mat-dialog-close]="later()">Remove</button>
    </mat-dialog-actions>
  `,
})
export class TeamRemoveDialog {
  protected readonly data = inject<TeamRemoveData>(MAT_DIALOG_DATA);
  protected readonly later = signal(false);
}
