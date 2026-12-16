import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable } from 'rxjs';

export interface PromptOptions {
  readonly title: string;
  readonly label: string;
  readonly confirmLabel: string;
  readonly value?: string;
  readonly hint?: string;
  readonly maxLength?: number;
}

/** Asks for one line of text. */
@Component({
  selector: 'app-prompt-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <form (ngSubmit)="submit()">
      <mat-dialog-content
        ><div class="dialog-fields">
          <mat-form-field>
            <mat-label>{{ data.label }}</mat-label>
            <input
              matInput
              [formControl]="value"
              [attr.maxlength]="data.maxLength ?? 60"
              autocomplete="off"
              cdkFocusInitial
            />
            @if (data.hint) {
              <mat-hint>{{ data.hint }}</mat-hint>
            }
          </mat-form-field>
        </div></mat-dialog-content
      >
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="value.invalid">
          {{ data.confirmLabel }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class PromptDialog {
  protected readonly data = inject<PromptOptions>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<PromptDialog, string>>(MatDialogRef);
  protected readonly value = new FormControl(this.data.value ?? '', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/)],
  });

  protected submit(): void {
    if (this.value.valid) this.ref.close(this.value.value.trim());
  }
}

/** Emits the entered text, or undefined when cancelled. */
export function promptText(
  dialog: MatDialog,
  options: PromptOptions,
): Observable<string | undefined> {
  return dialog
    .open<PromptDialog, PromptOptions, string>(PromptDialog, { data: options, width: '420px' })
    .afterClosed();
}
