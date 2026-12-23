import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { EmployeeDetails } from '../../shared/employee/employee-details';
import { FieldError } from '../../shared/forms/field-error';
import { apiErrorMessage } from '../../shared/http/api-error';
import { displayDate } from '../../shared/util/dates';
import { ProjectLabelPipe, projectShort } from '../../shared/util/project-label';
import { AttendanceGateway } from './attendance.gateway';
import { TransferRequestRow } from './attendance.models';

export interface TransferDecisionData {
  readonly request: TransferRequestRow;
  readonly action: 'approve' | 'reject';
}

/** OK (transfers the worker from today) or Reject. Closes with the saved request. */
@Component({
  selector: 'app-transfer-decision-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EmployeeDetails,
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    ProjectLabelPipe,
  ],
  template: `
    <h2 mat-dialog-title>{{ approving ? 'Transfer worker' : 'Reject transfer request' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          <app-employee-details [employee]="r.employee" />
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <p class="about">
            Punches at {{ sites }} since {{ date(r.since) }} ({{ r.days }}
            {{ r.days === 1 ? 'day' : 'days' }} in a row, {{ r.site.device }}).
            {{
              approving
                ? 'The worker moves to the new project from today.'
                : 'The worker stays on the current project. You are not asked again while they stay at this site.'
            }}
          </p>
          @if (approving) {
            <mat-form-field subscriptSizing="dynamic">
              <mat-label>New project</mat-label>
              <mat-select formControlName="project">
                @for (p of r.choices; track p.id) {
                  <mat-option [value]="p.id">{{ p | projectLabel }}</mat-option>
                }
              </mat-select>
              @if (r.site.projects.length > 1) {
                <mat-hint
                  >Several projects use this punch device. Choose the one the worker works
                  for.</mat-hint
                >
              }
              <mat-error appFieldError="Choose the new project." />
            </mat-form-field>
          } @else {
            <mat-form-field subscriptSizing="dynamic">
              <mat-label>Reason (optional)</mat-label>
              <textarea matInput formControlName="note" rows="2" maxlength="500"></textarea>
            </mat-form-field>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : approving ? 'Transfer' : 'Reject request' }}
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
export class TransferDecisionDialog {
  private readonly data = inject<TransferDecisionData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(AttendanceGateway);
  private readonly ref =
    inject<MatDialogRef<TransferDecisionDialog, TransferRequestRow>>(MatDialogRef);

  protected readonly r = this.data.request;
  protected readonly approving = this.data.action === 'approve';
  protected readonly sites = this.r.site.projects.map((p) => projectShort(p)).join(' or ');
  protected readonly date = displayDate;

  // Filled in only when the device stands on one project; at a shared gate the user says which.
  protected readonly form = inject(NonNullableFormBuilder).group({
    project: [
      this.r.site.projects.length === 1 ? (this.r.choices[0]?.id ?? '') : '',
      this.approving ? [Validators.required] : [],
    ],
    note: [''],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const { project, note } = this.form.getRawValue();
    const save = this.approving
      ? this.gateway.approveTransfer(this.r.id, project)
      : this.gateway.rejectTransfer(this.r.id, note);
    save.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (e: unknown) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(e, 'Could not save. Try again.'));
      },
    });
  }
}
