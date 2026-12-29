import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { Observable, map } from 'rxjs';

import { EmployeeDetails, EmployeeSummary } from '../../../shared/employee/employee-details';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { DateInput } from '../../../shared/forms/date-input';
import { FieldError } from '../../../shared/forms/field-error';
import { addMonthsNoOverflow, businessToday } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import { EmployeeOptions, ProjectRef, TransferPayload } from '../employees.models';
import { ProjectLabelPipe, projectLabel, projectShort } from '../../../shared/util/project-label';

export interface TransferDialogData {
  readonly options: EmployeeOptions;
  /** One employee (profile) or several (bulk action on the list). */
  readonly employees: readonly {
    id: string;
    /** Current project, shown read-only as "From project". */
    project: ProjectRef | null;
    /** Shown at the top when one employee is moved. */
    details: EmployeeSummary;
  }[];
}

export interface TransferDialogResult {
  readonly transferred: number;
  readonly unchanged: number;
}

/**
 * Moves employees to another project. The API closes the open assignment
 * the day before and opens a new one; bulk moves are all-or-nothing.
 */
@Component({
  selector: 'app-transfer-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    FieldError,
    EmployeeDetails,
    ProjectLabelPipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ count() === 1 ? 'Transfer employee' : 'Transfer ' + count() + ' employees' }}
    </h2>
    @if (count() > 1) {
      <p class="dialog-subtitle">All of them move to the same project, or none do.</p>
    }
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content
        ><div class="dialog-fields">
          @if (count() === 1) {
            <app-employee-details [employee]="data.employees[0].details" />
          }
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>From project</mat-label>
            <input matInput [value]="from().label" disabled />
            @if (from().hint; as hint) {
              <mat-hint>{{ hint }}</mat-hint>
            }
          </mat-form-field>
          <mat-form-field>
            <mat-label>New project</mat-label>
            <mat-select formControlName="project" required>
              @for (p of projects(); track p.id) {
                <mat-option [value]="p.id">{{ p | projectLabel }}</mat-option>
              }
            </mat-select>
            @if (projects().length === 0) {
              <mat-hint>You may not move employees to another project.</mat-hint>
            }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Transfer date</mat-label>
            <input matInput type="date" formControlName="date" [max]="latest" required />
            <mat-hint>The previous assignment ends the day before.</mat-hint>
            <mat-error appFieldError [messages]="{ required: 'Enter the transfer date.' }" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Reason (optional)</mat-label>
            <textarea matInput formControlName="reason" rows="2" maxlength="500"></textarea>
          </mat-form-field></div
      ></mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="form.invalid || saving()">
          {{ saving() ? 'Transferring…' : 'Transfer' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class TransferDialog {
  protected readonly data = inject<TransferDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<TransferDialog, TransferDialogResult>>(MatDialogRef);
  private readonly gateway = inject(EmployeesGateway);

  protected readonly count = computed(() => this.data.employees.length);
  /** Distinct current projects of the employees being moved (null = no project). */
  private readonly currentProjects = computed(() => {
    const byId = new Map<string | null, ProjectRef | null>();
    for (const e of this.data.employees) byId.set(e.project?.id ?? null, e.project);
    return [...byId.values()];
  });

  /** "From project": one project, or "Multiple projects (n)" with a short list. */
  protected readonly from = computed<{ label: string; hint: string | null }>(() => {
    const list = this.currentProjects();
    if (list.length === 1) return { label: projectLabel(list[0]) || 'No project', hint: null };
    const names = list.map((p) => (p ? projectShort(p) : 'No project'));
    const shown = names.slice(0, 3).join(', ');
    const more = names.length > 3 ? ` and ${names.length - 3} more` : '';
    return { label: `Multiple projects (${list.length})`, hint: shown + more };
  });

  /** Projects the user may move people to, minus the one they are all on now. */
  protected readonly projects = computed<readonly ProjectRef[]>(() => {
    const list = this.currentProjects();
    const sameId = list.length === 1 ? (list[0]?.id ?? null) : null;
    return this.data.options.projects.filter((p) => p.can_transfer_to && p.id !== sameId);
  });
  /** The API takes a transfer up to a year ahead. */
  protected readonly latest = addMonthsNoOverflow(businessToday(), 12);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    project: ['', Validators.required],
    date: [businessToday(), Validators.required],
    reason: ['', Validators.maxLength(500)],
  });

  protected submit(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const payload: TransferPayload = {
      project: v.project,
      date: v.date,
      reason: v.reason.trim() || null,
    };
    this.saving.set(true);
    this.error.set(null);
    const ids = this.data.employees.map((e) => e.id);
    const request: Observable<TransferDialogResult> =
      ids.length === 1
        ? this.gateway.transfer(ids[0], payload).pipe(map(() => ({ transferred: 1, unchanged: 0 })))
        : this.gateway.bulkTransfer(ids, payload);
    request.subscribe({
      next: (result) => this.ref.close(result),
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'The transfer could not be saved.'));
        this.saving.set(false);
      },
    });
  }
}
