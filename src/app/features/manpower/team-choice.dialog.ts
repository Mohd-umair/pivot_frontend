import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { DateInput } from '../../shared/forms/date-input';
import { FieldError } from '../../shared/forms/field-error';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../shared/http/api-error';
import { displayDate } from '../../shared/util/dates';
import { TeamGateway } from './team.gateway';
import { TeamDay, TeamOptions, TeamResult } from './team.models';

export interface TeamChoiceData {
  readonly project: string;
  readonly date: string;
  readonly people: readonly string[];
  readonly zones: TeamDay['zones'];
  readonly categories: TeamOptions['categories'];
  /** Filled in when changing people who are already in the team. */
  readonly change: {
    readonly zone: string;
    readonly category: string;
    readonly until: string;
  } | null;
}

/** Longest period of one choice, the first day included (backend ForemanTeam::MAX_DAYS). */
const MAX_DAYS = 31;

/** Work area, category and last day for the chosen workers. */
@Component({
  selector: 'app-team-choice-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ data.change ? 'Change' : 'Add to my team' }}: {{ data.people.length }}
      {{ data.people.length === 1 ? 'worker' : 'workers' }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          @if (data.zones.length > 0) {
            <mat-form-field>
              <mat-label>Work area</mat-label>
              <mat-select formControlName="zone">
                @for (z of data.zones; track z.id) {
                  <mat-option [value]="z.id">{{ z.name }}</mat-option>
                }
              </mat-select>
              <mat-error appFieldError="Choose the work area." />
            </mat-form-field>
          }
          <mat-form-field>
            <mat-label>Category</mat-label>
            <mat-select formControlName="category">
              @for (c of data.categories; track c.id) {
                <mat-option [value]="c.id">{{ c.name }}</mat-option>
              }
            </mat-select>
            <mat-error appFieldError="Choose the category." />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Until</mat-label>
            <input matInput type="date" formControlName="until" [min]="data.date" [max]="lastDay" />
            <mat-hint>The last day, from {{ date(data.date) }}.</mat-hint>
            <mat-error appFieldError [messages]="{ required: 'Choose the last day.' }" />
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
})
export class TeamChoiceDialog {
  protected readonly data = inject<TeamChoiceData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(TeamGateway);
  private readonly ref = inject<MatDialogRef<TeamChoiceDialog, TeamResult>>(MatDialogRef);
  protected readonly date = displayDate;
  protected readonly lastDay = addDays(this.data.date, MAX_DAYS - 1);

  protected readonly form = inject(NonNullableFormBuilder).group({
    zone: [
      this.data.change?.zone ?? (this.data.zones.length === 1 ? this.data.zones[0].id : ''),
      this.data.zones.length > 0 ? [Validators.required] : [],
    ],
    category: [this.data.change?.category ?? '', Validators.required],
    until: [this.data.change?.until ?? this.data.date, Validators.required],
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
      .choose({
        project: this.data.project,
        date: this.data.date,
        until: v.until,
        people: this.data.people,
        zone: v.zone || null,
        category: v.category,
      })
      .subscribe({
        next: (result) => this.ref.close(result),
        error: (err: unknown) => {
          this.saving.set(false);
          const fields = apiFieldErrors(err);
          const left = applyServerErrors(this.form, fields);
          if (left.length > 0) this.error.set(left.join(' '));
          else if (Object.keys(fields).length === 0) {
            this.error.set(apiErrorMessage(err, 'Could not save the team.'));
          }
        },
      });
  }
}

/** yyyy-mm-dd plus some days. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
