import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { Project } from '../../core/project/project.models';
import { FieldError } from '../../shared/forms/field-error';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../shared/http/api-error';
import { projectLabel } from '../../shared/util/project-label';
import { ManpowerGateway } from './manpower.gateway';
import { Zone } from './manpower.models';

export interface ZoneDialogData {
  /** The zone to change; null to add one. */
  readonly zone: Zone | null;
  readonly projects: readonly Project[];
  /** Project picked in the top bar, used for a new zone. */
  readonly project: string | null;
}

/** Add a zone to a project, or change it. */
@Component({
  selector: 'app-zone-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.zone ? 'Edit zone' : 'Add zone' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Project</mat-label>
            <mat-select formControlName="project">
              @for (p of projects; track p.id) {
                <mat-option [value]="p.id">{{ label(p) }}</mat-option>
              }
            </mat-select>
            <mat-error appFieldError="Choose the project." />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Zone name</mat-label>
            <input matInput formControlName="name" maxlength="100" autocomplete="off" />
            <mat-hint>As the site calls it, for example Zone A.</mat-hint>
            <mat-error appFieldError [messages]="{ required: 'Type the name of the zone.' }" />
          </mat-form-field>
          @if (data.zone) {
            <mat-form-field>
              <mat-label>Status</mat-label>
              <mat-select formControlName="is_active">
                <mat-option [value]="true">In use</mat-option>
                <mat-option [value]="false">Not in use</mat-option>
              </mat-select>
            </mat-form-field>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : data.zone ? 'Save' : 'Add zone' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class ZoneDialog {
  protected readonly data = inject<ZoneDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ManpowerGateway);
  private readonly ref = inject<MatDialogRef<ZoneDialog, Zone>>(MatDialogRef);
  protected readonly label = projectLabel;

  // A zone stays in its project, so that is all its box offers.
  protected readonly projects = this.data.zone ? [this.data.zone.project] : this.data.projects;
  protected readonly form = inject(NonNullableFormBuilder).group({
    project: [
      {
        value: startProject(this.data.zone, this.projects, this.data.project),
        disabled: !!this.data.zone,
      },
      Validators.required,
    ],
    name: [this.data.zone?.name ?? '', [Validators.required, Validators.pattern(/\S/)]],
    is_active: [this.data.zone?.is_active ?? true],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const payload = { name: v.name.trim(), is_active: v.is_active };
    this.saving.set(true);
    this.error.set(null);
    const request = this.data.zone
      ? this.gateway.updateZone(this.data.zone.id, payload)
      : this.gateway.createZone({ ...payload, project: v.project });
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        const left = applyServerErrors(this.form, fields);
        if (left.length > 0) this.error.set(left.join(' '));
        else if (Object.keys(fields).length === 0) {
          this.error.set(apiErrorMessage(err, 'Could not save the zone.'));
        }
      },
    });
  }
}

/** The record's project, else the picked one, else the only one there is. */
export function startProject(
  record: { readonly project: Project } | null,
  projects: readonly Project[],
  picked: string | null,
): string {
  if (record) return record.project.id;
  if (projects.some((p) => p.id === picked)) return picked ?? '';
  return projects.length === 1 ? projects[0].id : '';
}
