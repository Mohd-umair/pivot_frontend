import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';

import { apiErrorMessage } from '../../shared/http/api-error';
import { OrgChartGateway } from './org-chart.gateway';
import { ChartPosition, Designation } from './org-chart.models';

export interface WorksUnderDialogData {
  readonly designation: Designation;
  /** Every designation it can work under. */
  readonly options: readonly ChartPosition[];
}

/** The standard structure, one line of it: under which designation this one normally works. Closes with true when saved. */
@Component({
  selector: 'app-works-under-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>Normally works under</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <p class="m-0">
            On the chart of a project, a new post of <strong>{{ data.designation.title }}</strong>
            is placed under a post of the designation you choose here. It is the same for all
            projects.
          </p>
          <mat-form-field>
            <mat-label>Works under</mat-label>
            <mat-select formControlName="under">
              <mat-option [value]="null">Nobody (top of the chart)</mat-option>
              @for (o of options; track o.id) {
                <mat-option [value]="o.id">{{ o.title }}</mat-option>
              }
            </mat-select>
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
export class WorksUnderDialog {
  protected readonly data = inject<WorksUnderDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(OrgChartGateway);
  private readonly ref = inject<MatDialogRef<WorksUnderDialog, boolean>>(MatDialogRef);

  protected readonly options = this.data.options.filter((o) => o.id !== this.data.designation.id);
  protected readonly form = inject(FormBuilder).group({
    under: [this.data.designation.works_under?.id ?? null],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.gateway.worksUnder(this.data.designation.id, this.form.getRawValue().under).subscribe({
      next: () => this.ref.close(true),
      error: (err: unknown) => {
        this.error.set(apiErrorMessage(err, 'Could not save the designation.'));
        this.saving.set(false);
      },
    });
  }
}
