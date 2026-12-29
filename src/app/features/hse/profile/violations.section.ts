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

import { EmployeeDetails } from '../../../shared/employee/employee-details';
import { businessToday, displayDate } from '../../../shared/util/dates';
import { Violation, WARNING_LABELS, WarningLevel } from '../hse.models';
import { Card } from '../../../shared/ui/card';
import { Pill } from '../../../shared/ui/pill';
import { allows } from '../../employees/employees.models';
import { HseRecordDialog, HseSection, textOrNull, RecordAction } from './hse-base';
import { FieldError } from '../../../shared/forms/field-error';
import { DateInput } from '../../../shared/forms/date-input';

const LEVEL_ICONS: Record<WarningLevel, string> = {
  verbal: 'record_voice_over',
  written: 'description',
  final: 'gpp_bad',
};

@Component({
  selector: 'app-violation-dialog',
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
    <h2 mat-dialog-title>{{ data.record ? 'Edit violation' : 'Record violation' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        <div class="dialog-fields">
          <app-employee-details [employee]="data.employee" />
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Violation</mat-label>
            <mat-select formControlName="violation_type">
              @for (t of types(); track t.id) {
                <mat-option [value]="t.id">{{ t.name }}</mat-option>
              }
            </mat-select>
            <mat-error appFieldError="Choose the violation." />
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Date</mat-label>
              <input matInput type="date" formControlName="occurred_on" [max]="today" />
              <mat-error appFieldError [messages]="{ required: 'Enter the date.' }" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Warning level</mat-label>
              <mat-select formControlName="warning_level">
                @if (!data.record) {
                  <mat-option value=""
                    >Default for this violation ({{ defaultLevel() }})</mat-option
                  >
                }
                @for (l of levels; track l) {
                  <mat-option [value]="l">{{ levelLabels[l] }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>
          <mat-form-field>
            <mat-label>What happened (optional)</mat-label>
            <textarea matInput rows="3" formControlName="description" maxlength="2000"></textarea>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Action taken (optional)</mat-label>
            <textarea matInput rows="2" formControlName="action_taken" maxlength="2000"></textarea>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Reported by (optional)</mat-label>
            <input matInput formControlName="reported_by" maxlength="150" />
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
export class ViolationDialog extends HseRecordDialog<'violations'> {
  protected readonly kind = 'violations';
  protected readonly levelLabels = WARNING_LABELS;
  protected readonly levels = Object.keys(WARNING_LABELS) as WarningLevel[];
  protected readonly today = businessToday();
  private readonly record = this.data.record;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    violation_type: [this.record?.violation_type.id ?? '', Validators.required],
    occurred_on: [this.record?.occurred_on ?? this.today, Validators.required],
    warning_level: [(this.record?.warning_level ?? '') as WarningLevel | ''],
    description: [this.record?.description ?? ''],
    action_taken: [this.record?.action_taken ?? ''],
    reported_by: [this.record?.reported_by ?? ''],
  });

  protected readonly types = computed(() => {
    const active = this.options().violation_types;
    const own = this.record?.violation_type;
    return own && !active.some((t) => t.id === own.id)
      ? [
          ...active,
          { id: own.id, name: `${own.name} (retired)`, default_severity: 'verbal' as const },
        ]
      : active;
  });

  private readonly typeId = toSignal(this.form.controls.violation_type.valueChanges, {
    initialValue: this.form.controls.violation_type.value,
  });
  protected readonly defaultLevel = computed(() => {
    const level = this.types().find((t) => t.id === this.typeId())?.default_severity;
    return level ? WARNING_LABELS[level] : 'choose a violation';
  });

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.save(this.form, {
      violation_type: v.violation_type,
      occurred_on: v.occurred_on,
      warning_level: v.warning_level || null,
      description: textOrNull(v.description),
      action_taken: textOrNull(v.action_taken),
      reported_by: textOrNull(v.reported_by),
    });
  }
}

/** Safety violations and the warning given. */
@Component({
  selector: 'app-violations-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, Pill, MatButtonModule, MatIconModule, MatProgressBarModule, MatTooltipModule],
  template: `
    <app-card
      nested
      title="Violations"
      [subtitle]="isEmpty() ? null : 'Safety violations and the warning given.'"
    >
      @if (isEmpty()) {
        <app-pill cardStatus>Nothing recorded yet</app-pill>
      }
      @if (canAdd()) {
        <button cardActions mat-stroked-button type="button" (click)="add()">
          <mat-icon>add</mat-icon>
          Record violation
        </button>
      }

      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
        </div>
      }
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading violations" />
      } @else if (rows().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              Violations
            </caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Violation</th>
                <th scope="col">Warning</th>
                <th scope="col">What happened</th>
                <th scope="col">Reported by</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (v of rows(); track v.id) {
                <tr>
                  <td class="nowrap">{{ date(v.occurred_on) }}</td>
                  <td>{{ v.violation_type.name }}</td>
                  <td>
                    <span class="tag" [attr.data-level]="v.warning_level">
                      <mat-icon aria-hidden="true">{{ levelIcons[v.warning_level] }}</mat-icon>
                      {{ levelLabels[v.warning_level] }}
                    </span>
                  </td>
                  <td>
                    <div class="clamp">
                      {{ v.description ?? '—' }}
                    </div>
                  </td>
                  <td>{{ v.reported_by ?? '—' }}</td>
                  <td class="actions">
                    @if (canEdit()) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="edit(v)"
                        aria-label="Edit violation"
                        matTooltip="Edit"
                      >
                        <mat-icon>edit</mat-icon>
                      </button>
                    }
                    @if (canDelete()) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="remove(v, describe(v))"
                        aria-label="Delete violation"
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
export class ViolationsSection extends HseSection<'violations'> {
  protected readonly kind = 'violations';
  protected readonly editor = ViolationDialog;
  protected readonly noun = 'violation';
  protected readonly levelLabels = WARNING_LABELS;
  protected readonly levelIcons = LEVEL_ICONS;

  protected allowed(action: RecordAction): boolean {
    return allows(this.employee(), `safety.violations.${action}`);
  }

  protected describe(v: Violation): string {
    return `"${v.violation_type.name}" on ${displayDate(v.occurred_on)}`;
  }
}
