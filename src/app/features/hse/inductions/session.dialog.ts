import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';

import { Project } from '../../../core/project/project.models';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { businessToday } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { HseGateway } from '../hse.gateway';
import { injectRefresherMonths, refresherPreview } from '../refresher-months';
import { EmployeeRef, INDUCTION_TYPE_LABELS, InductionType } from '../hse.models';
import { FieldError } from '../../../shared/forms/field-error';
import { DateInput } from '../../../shared/forms/date-input';

export interface SessionDialogData {
  /** Projects the user may record HSE data on. */
  readonly projects: readonly Project[];
  readonly projectId: string | null;
  readonly employees: readonly EmployeeRef[];
}

/** One induction session (toolbox talk, refresher...) attended by many workers. */
@Component({
  selector: 'app-session-dialog',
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
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>Record attendance</h2>
    <p class="dialog-subtitle">
      {{ data.employees.length }} {{ data.employees.length === 1 ? 'worker' : 'workers' }}
      attended one induction session.
    </p>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Project</mat-label>
            <mat-select formControlName="project">
              @for (p of data.projects; track p.id) {
                <mat-option [value]="p.id">{{ label(p) }}</mat-option>
              }
            </mat-select>
            <mat-hint>Every worker must be on this project.</mat-hint>
            <mat-error appFieldError="Choose the project." />
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Induction type</mat-label>
              <mat-select formControlName="induction_type">
                @for (t of types; track t) {
                  <mat-option [value]="t">{{ labels[t] }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Date</mat-label>
              <input matInput type="date" formControlName="conducted_on" [max]="today" />
              <mat-hint>{{ nextDue() }}</mat-hint>
              <mat-error appFieldError [messages]="{ required: 'Enter the date.' }" />
            </mat-form-field>
          </div>
          <mat-form-field>
            <mat-label>Conducted by (optional)</mat-label>
            <input matInput formControlName="conducted_by" maxlength="150" />
          </mat-form-field>

          <p class="who">Attendees</p>
          <ul class="attendees">
            @for (e of data.employees; track e.id) {
              <li>
                <span class="mono">{{ e.employee_no }}</span> {{ e.full_name }}
              </li>
            }
          </ul>
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : 'Record for ' + data.employees.length }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .who {
      margin: 8px 0 4px;
      font: 600 13px/20px var(--app-font);
    }
    .attendees {
      margin: 0;
      padding: 8px 12px;
      max-height: 180px;
      overflow: auto;
      list-style: none;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      font-size: 13px;
      line-height: 24px;
    }
    .mono {
      font-family: var(--app-mono);
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
      margin-right: 6px;
    }
  `,
})
export class SessionDialog {
  protected readonly data = inject<SessionDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<SessionDialog, number>>(MatDialogRef);
  private readonly gateway = inject(HseGateway);

  protected readonly labels = INDUCTION_TYPE_LABELS;
  protected readonly types = Object.keys(INDUCTION_TYPE_LABELS) as InductionType[];
  protected readonly today = businessToday();
  protected readonly label = projectLabel;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    project: [this.data.projectId ?? '', Validators.required],
    induction_type: ['refresher' as InductionType, Validators.required],
    conducted_on: [this.today, Validators.required],
    conducted_by: [''],
  });

  private readonly conductedOn = toSignal(this.form.controls.conducted_on.valueChanges, {
    initialValue: this.form.controls.conducted_on.value,
  });
  private readonly months = injectRefresherMonths();
  protected readonly nextDue = computed(() => refresherPreview(this.conductedOn(), this.months()));

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    this.gateway
      .recordSession({
        ...v,
        conducted_by: v.conducted_by.trim() || null,
        employees: this.data.employees.map((e) => e.id),
      })
      .subscribe({
        next: (recorded) => this.ref.close(recorded),
        error: (err: unknown) => {
          const fields = apiFieldErrors(err);
          const unmatched = applyServerErrors(this.form, fields);
          this.error.set(
            unmatched[0] ?? (Object.keys(fields).length ? null : apiErrorMessage(err)),
          );
          this.saving.set(false);
        },
      });
  }
}
