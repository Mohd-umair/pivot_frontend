import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

import { Project } from '../../core/project/project.models';
import { FieldError } from '../../shared/forms/field-error';
import { apiErrorMessage } from '../../shared/http/api-error';
import { SelectSearch } from '../../shared/ui/select-search.directive';
import { ProjectLabelPipe } from '../../shared/util/project-label';
import { AttendanceGateway } from './attendance.gateway';
import { PunchDevice, movedQuestion } from './attendance.models';

export interface PunchDeviceDialogData {
  readonly device: PunchDevice;
  readonly projects: readonly Project[];
}

/** The project(s) one punch device stands on, and whether its punches count. */
@Component({
  selector: 'app-punch-device-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatSelectModule,
    MatSlideToggleModule,
    ProjectLabelPipe,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.device.name ?? data.device.serial }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <p class="serial">Serial number {{ data.device.serial }}</p>
          @if (data.device.maybe_moved; as hint) {
            <p class="moved">{{ question(hint) }}</p>
          }
          <mat-form-field subscriptSizing="dynamic">
            <mat-label>Projects</mat-label>
            <mat-select formControlName="projects" multiple>
              @for (p of data.projects; track p.id) {
                <mat-option [value]="p.id">{{ p | projectLabel }}</mat-option>
              }
            </mat-select>
            <mat-hint
              >Choose more than one only when workers of several projects use this device.</mat-hint
            >
            <mat-error appFieldError />
          </mat-form-field>
          <mat-slide-toggle class="mt-3" formControlName="counted"
            >Count punches on this device</mat-slide-toggle
          >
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
    .moved {
      margin: 0 0 12px;
      color: var(--tone-warning);
    }
    .serial {
      margin: 0 0 12px;
      font-size: 13px;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class PunchDeviceDialog {
  protected readonly data = inject<PunchDeviceDialogData>(MAT_DIALOG_DATA);
  protected readonly question = movedQuestion;
  private readonly gateway = inject(AttendanceGateway);
  private readonly ref = inject<MatDialogRef<PunchDeviceDialog, boolean>>(MatDialogRef);

  // Without a project yet, the suggestion is ticked so the admin only has to check it.
  protected readonly form = inject(NonNullableFormBuilder).group({
    projects: [
      this.data.device.projects.length > 0
        ? this.data.device.projects.map((p) => p.id)
        : [...(this.data.device.suggested ?? [])],
    ],
    counted: [this.data.device.counted],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.gateway.updateDevice(this.data.device.id, this.form.getRawValue()).subscribe({
      next: () => this.ref.close(true),
      error: (e: unknown) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(e, 'Could not save the device.'));
      },
    });
  }
}
