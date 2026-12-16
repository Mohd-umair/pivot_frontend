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

import { addMonthsNoOverflow, businessToday, displayDate } from '../../../shared/util/dates';
import { ComplianceBadge } from '../../employees/ui/employee-badges';
import { INDUCTION_TYPE_LABELS, Induction, InductionType } from '../hse.models';
import { HseRecordDialog, HseSection, textOrNull } from './hse-base';

@Component({
  selector: 'app-induction-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
            <mat-hint>
              @if (nextDue(); as due) {
                Next refresher due {{ due }} (every {{ options().refresher_months }} months)
              }
            </mat-hint>
            @if (form.controls.conducted_on.hasError('server')) {
              <mat-error>{{ form.controls.conducted_on.getError('server') }}</mat-error>
            } @else if (form.controls.conducted_on.invalid) {
              <mat-error>Enter the date of the induction.</mat-error>
            }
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
  protected readonly nextDue = computed(() => {
    const on = this.conductedOn();
    return on ? displayDate(addMonthsNoOverflow(on, this.options().refresher_months)) : '';
  });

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
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
    ComplianceBadge,
  ],
  template: `
    <div class="section-header">
      <div>
        <h3 class="section-title">Induction</h3>
        <p class="section-subtitle">
          Refresher every {{ options().refresher_months }} months, computed from the induction date.
        </p>
      </div>
      @if (canEdit()) {
        <button mat-stroked-button type="button" (click)="add()">
          <mat-icon>add</mat-icon>
          Record induction
        </button>
      }
    </div>

    @if (error(); as message) {
      <div class="error-banner" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
      </div>
    }
    @if (loading()) {
      <mat-progress-bar mode="indeterminate" aria-label="Loading inductions" />
    } @else if (rows().length === 0) {
      <p class="empty">No induction recorded yet.</p>
    } @else {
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
                <td>{{ date(i.conducted_on) }}</td>
                <td>{{ i.conducted_by ?? '—' }}</td>
                <td>{{ i.project?.code ?? '—' }}</td>
                <td>{{ date(i.next_refresher_due) || '—' }}</td>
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
  `,
  styleUrls: ['../../admin/admin.scss', './hse-section.scss'],
})
export class InductionsSection extends HseSection<'inductions'> {
  protected readonly kind = 'inductions';
  protected readonly editor = InductionDialog;
  protected readonly noun = 'induction';
  protected readonly labels = INDUCTION_TYPE_LABELS;

  protected describe(i: Induction): string {
    return `The ${this.labels[i.induction_type].toLowerCase()} induction of ${displayDate(i.conducted_on)}`;
  }
}
