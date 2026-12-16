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

import { apiErrorMessage } from '../../../shared/http/api-error';
import { businessToday } from '../../../shared/util/dates';
import { EmployeesGateway } from '../employees.gateway';
import { EmployeeOptions, ProjectRef, TransferPayload } from '../employees.models';
import { ProjectLabelPipe } from '../../../shared/util/project-label';

export interface TransferDialogData {
  readonly options: EmployeeOptions;
  /** One employee (profile) or several (bulk action on the list). */
  readonly employees: readonly { id: string; label: string; projectId: string | null }[];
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
    <p class="dialog-subtitle">
      {{
        count() === 1
          ? data.employees[0].label
          : 'All of them move to the same project, or none do.'
      }}
    </p>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content
        ><div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>New project</mat-label>
            <mat-select formControlName="project" required>
              @for (p of projects(); track p.id) {
                <mat-option [value]="p.id">{{ p | projectLabel }}</mat-option>
              }
            </mat-select>
            @if (projects().length === 0) {
              <mat-hint>You cannot edit HR records on any project.</mat-hint>
            }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Transfer date</mat-label>
            <input matInput type="date" formControlName="date" required />
            <mat-hint>The previous assignment ends the day before.</mat-hint>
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
  protected readonly projects = computed<readonly ProjectRef[]>(() =>
    this.data.options.projects.filter((p) => p.can_edit),
  );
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
