import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Observable, filter } from 'rxjs';

import { FieldError } from '../../shared/forms/field-error';
import { apiErrorMessage } from '../../shared/http/api-error';

export interface ReasonDialogData {
  readonly title: string;
  readonly about: readonly string[];
  /** Name of the text box; null = nothing to write. */
  readonly label: string | null;
  readonly button: string;
  readonly save: (reason: string) => Observable<unknown>;
}

/** Asks for a reason and saves it. Emits once when it is saved. */
export function askReason(dialog: MatDialog, data: ReasonDialogData): Observable<boolean> {
  return dialog
    .open<ReasonDialog, ReasonDialogData, boolean>(ReasonDialog, { data })
    .afterClosed()
    .pipe(filter((saved) => saved === true));
}

@Component({
  selector: 'app-reason-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @for (line of data.about; track line) {
            <p class="about">{{ line }}</p>
          }
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          @if (data.label; as label) {
            <mat-form-field>
              <mat-label>{{ label }}</mat-label>
              <textarea matInput formControlName="reason" rows="2" maxlength="500"></textarea>
              <mat-error appFieldError="Write the reason." />
            </mat-form-field>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : data.button }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .about {
      margin: 0 0 12px;
    }
  `,
})
export class ReasonDialog {
  protected readonly data = inject<ReasonDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ReasonDialog, boolean>>(MatDialogRef);

  protected readonly form = new FormGroup({
    reason: new FormControl('', {
      nonNullable: true,
      validators: this.data.label === null ? [] : [Validators.required, Validators.pattern(/\S/)],
    }),
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.data.save(this.form.getRawValue().reason.trim()).subscribe({
      next: () => this.ref.close(true),
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Could not save.'));
      },
    });
  }
}
