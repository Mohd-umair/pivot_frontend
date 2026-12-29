import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { FieldError } from '../../shared/forms/field-error';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../shared/http/api-error';
import { displayDate, displayTime } from '../../shared/util/dates';
import { ReviewGateway } from './review.gateway';
import { CorrectionKind, Problem } from './review.models';

export interface ProblemDialogData {
  readonly project: string;
  readonly date: string;
  readonly problem: Problem;
  readonly kind: CorrectionKind;
}

export const CORRECTION_NAMES: Record<CorrectionKind, string> = {
  times: 'Enter times',
  absent: 'Was not here',
  no_team: 'No foreman needed',
};

/** Settles one attendance problem, always with a reason. Closes with true. */
@Component({
  selector: 'app-problem-dialog',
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
    <h2 mat-dialog-title>{{ title }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          <p class="about">
            {{ p.name }} · {{ p.punch_no }} · {{ date(data.date) }}
            @if (p.foreman) {
              · Foreman: {{ p.foreman }}
            }
            @if (p.in_at) {
              · Punch at {{ time(p.in_at) }}
            }
          </p>
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          @if (data.kind === 'times') {
            <div class="dialog-fields__row">
              <mat-form-field>
                <mat-label>Time in</mat-label>
                <input matInput type="time" formControlName="in" />
                <mat-error appFieldError="Enter the time in." />
              </mat-form-field>
              <mat-form-field>
                <mat-label>Time out</mat-label>
                <input matInput type="time" formControlName="out" />
                <mat-hint>Earlier = next day</mat-hint>
                <mat-error appFieldError="Enter the time out." />
              </mat-form-field>
            </div>
          }
          <mat-form-field>
            <mat-label>Reason</mat-label>
            <textarea matInput formControlName="reason" rows="2" maxlength="500"></textarea>
            <mat-error appFieldError="Write the reason." />
          </mat-form-field>
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : 'Save' }}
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
export class ProblemDialog {
  protected readonly data = inject<ProblemDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ReviewGateway);
  private readonly ref = inject<MatDialogRef<ProblemDialog, boolean>>(MatDialogRef);

  protected readonly p = this.data.problem;
  protected readonly title = CORRECTION_NAMES[this.data.kind];
  protected readonly date = displayDate;
  protected readonly time = displayTime;

  private readonly forTimes = this.data.kind === 'times' ? [Validators.required] : [];
  protected readonly form = inject(NonNullableFormBuilder).group({
    // The one punch may be the in or the out, so it is shown above and not filled in.
    in: ['', this.forTimes],
    out: ['', this.forTimes],
    reason: ['', [Validators.required, Validators.pattern(/\S/)]],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    this.gateway
      .settle({
        project: this.data.project,
        date: this.data.date,
        punch_no: this.p.punch_no,
        kind: this.data.kind,
        in: v.in || null,
        out: v.out || null,
        reason: v.reason.trim(),
      })
      .subscribe({
        next: () => this.ref.close(true),
        error: (err: unknown) => {
          this.saving.set(false);
          const fields = apiFieldErrors(err);
          const left = applyServerErrors(this.form, fields);
          if (left.length > 0) this.error.set(left.join(' '));
          else if (Object.keys(fields).length === 0) {
            this.error.set(apiErrorMessage(err, 'Could not save.'));
          }
        },
      });
  }
}
