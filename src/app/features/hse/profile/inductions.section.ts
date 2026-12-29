import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { MatTooltipModule } from '@angular/material/tooltip';

import { businessToday, displayDate } from '../../../shared/util/dates';
import { ComplianceBadge } from '../../employees/ui/employee-badges';
import { INDUCTION_TYPE_LABELS, Induction, InductionType } from '../hse.models';
import { Card } from '../../../shared/ui/card';
import { Pill } from '../../../shared/ui/pill';
import { EmployeeDetails } from '../../../shared/employee/employee-details';
import { injectRefresherMonths, refresherPreview } from '../refresher-months';
import { allows } from '../../employees/employees.models';
import { HseRecordDialog, HseSection, textOrNull, RecordAction } from './hse-base';
import { FieldError } from '../../../shared/forms/field-error';
import { DateInput } from '../../../shared/forms/date-input';

@Component({
  selector: 'app-induction-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    EmployeeDetails,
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
    <h2 mat-dialog-title>{{ data.record ? 'Edit induction' : 'Record induction' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        <div class="dialog-fields">
          <app-employee-details [employee]="data.employee" />
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Induction type</mat-label>
            <mat-select formControlName="induction_type">
              @for (t of types; track t) {
                <mat-option [value]="t">{{ labels[t] }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Conducted on</mat-label>
            <input matInput type="date" formControlName="conducted_on" [max]="today" />
            <mat-hint>{{ nextDue() }}</mat-hint>
            <mat-error
              appFieldError
              [messages]="{ required: 'Enter the date of the induction.' }"
            />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Conducted by (optional)</mat-label>
            <input matInput formControlName="conducted_by" maxlength="150" />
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
export class InductionDialog extends HseRecordDialog<'inductions'> {
  protected readonly kind = 'inductions';
  protected readonly labels = INDUCTION_TYPE_LABELS;
  protected readonly types = Object.keys(INDUCTION_TYPE_LABELS) as InductionType[];
  protected readonly today = businessToday();

  protected readonly form = inject(FormBuilder).nonNullable.group({
    induction_type: [
      this.data.record?.induction_type ?? ('initial' as InductionType),
      Validators.required,
    ],
    conducted_on: [this.data.record?.conducted_on ?? this.today, Validators.required],
    conducted_by: [this.data.record?.conducted_by ?? ''],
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
    this.save(this.form, { ...v, conducted_by: textOrNull(v.conducted_by) });
  }
}

/** Induction history; the newest row drives the worker's induction status. */
@Component({
  selector: 'app-inductions-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    Pill,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    ComplianceBadge,
  ],
  template: `
    <app-card
      nested
      title="Induction"
      [subtitle]="
        isEmpty() || !months()
          ? null
          : 'Refresher every ' + months() + ' months, computed from the induction date.'
      "
    >
      @if (isEmpty()) {
        <app-pill cardStatus>Nothing recorded yet</app-pill>
      }
      @if (canAdd()) {
        <button cardActions mat-stroked-button type="button" (click)="add()">
          <mat-icon>add</mat-icon>
          Record induction
        </button>
      }

      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
        </div>
      }
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading inductions" />
      } @else if (rows().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Inductions
            </caption>
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">Conducted on</th>
                <th scope="col">Conducted by</th>
                <th scope="col">Project</th>
                <th scope="col">Next refresher</th>
                <th scope="col">Status</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (i of rows(); track i.id; let first = $first) {
                <tr [class.history-row]="!first">
                  <td>{{ labels[i.induction_type] }}</td>
                  <td class="nowrap">{{ date(i.conducted_on) }}</td>
                  <td>{{ i.conducted_by ?? '—' }}</td>
                  <td>{{ i.project?.code ?? '—' }}</td>
                  <td class="nowrap">{{ date(i.next_refresher_due) || '—' }}</td>
                  <td>
                    @if (first) {
                      <app-compliance [status]="employee().compliance?.induction_status" />
                    } @else {
                      <span class="muted">Superseded</span>
                    }
                  </td>
                  <td class="actions">
                    @if (canEdit()) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="edit(i)"
                        aria-label="Edit induction"
                        matTooltip="Edit"
                      >
                        <mat-icon>edit</mat-icon>
                      </button>
                    }
                    @if (canDelete()) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="remove(i, describe(i))"
                        aria-label="Delete induction"
                        matTooltip="Delete"
                      >
                        <mat-icon>delete</mat-icon>
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-card>
  `,
  styleUrls: ['../../admin/admin.scss', './hse-section.scss'],
})
export class InductionsSection extends HseSection<'inductions'> {
  protected readonly kind = 'inductions';
  protected readonly editor = InductionDialog;
  protected readonly noun = 'induction';
  protected readonly labels = INDUCTION_TYPE_LABELS;

  protected readonly months = injectRefresherMonths();

  protected allowed(action: RecordAction): boolean {
    return allows(this.employee(), `safety.inductions.${action}`);
  }

  protected describe(i: Induction): string {
    return `The ${this.labels[i.induction_type].toLowerCase()} induction of ${displayDate(i.conducted_on)}`;
  }
}
