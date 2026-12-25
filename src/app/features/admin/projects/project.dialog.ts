import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { DateInput } from '../../../shared/forms/date-input';
import { FieldError } from '../../../shared/forms/field-error';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { ProjectsAdminGateway } from './projects-admin.gateway';
import { AdminProject } from './projects-admin.models';

/** Add a project (no data) or edit one. */
@Component({
  selector: 'app-project-dialog',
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
  ],
  template: `
    <h2 mat-dialog-title>{{ project ? 'Edit project' : 'Add project' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        @if (error()) {
          <p role="alert" class="m-0 mb-4 text-sm" style="color: var(--mat-sys-error)">
            {{ error() }}
          </p>
        }
        <div class="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <mat-form-field subscriptSizing="dynamic">
            <mat-label>Code</mat-label>
            <input
              matInput
              formControlName="code"
              autocomplete="off"
              maxlength="30"
              placeholder="P165"
              required
            />
            <mat-hint>Use the ERP code, so the ERP sync does not add it a second time.</mat-hint>
            <mat-error appFieldError [messages]="{ required: 'Type the project code.' }" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Name</mat-label>
            <input matInput formControlName="name" autocomplete="off" maxlength="255" required />
            <mat-error appFieldError [messages]="{ required: 'Type the project name.' }" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Type</mat-label>
            <mat-select formControlName="group" required>
              <mat-option value="project">Project</mat-option>
              <mat-option value="department">Department</mat-option>
            </mat-select>
            <mat-hint>{{
              project?.is_head_office
                ? 'Head Office is always a department.'
                : 'Department = an office, store or workshop.'
            }}</mat-hint>
            <mat-error appFieldError />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Status</mat-label>
            <mat-select formControlName="status" required>
              <mat-option value="active">Active</mat-option>
              <mat-option value="on_hold">On hold</mat-option>
              <mat-option value="closed">Closed</mat-option>
            </mat-select>
            <mat-error appFieldError />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Client (optional)</mat-label>
            <input matInput formControlName="client" autocomplete="off" maxlength="255" />
            <mat-error appFieldError />
          </mat-form-field>
          <mat-form-field>
            <mat-label>City (optional)</mat-label>
            <input matInput formControlName="location_city" autocomplete="off" maxlength="100" />
            <mat-error appFieldError />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Starts (optional)</mat-label>
            <input
              matInput
              type="date"
              formControlName="start_date"
              min="1970-01-01"
              max="2099-12-31"
            />
            <mat-error appFieldError />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Ends (optional)</mat-label>
            <input
              matInput
              type="date"
              formControlName="end_date"
              [min]="startDate() || '1970-01-01'"
              max="2099-12-31"
            />
            <mat-error appFieldError />
          </mat-form-field>
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ project ? 'Save' : 'Add project' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class ProjectDialog {
  protected readonly project = inject<AdminProject | null>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProjectsAdminGateway);
  private readonly ref = inject<MatDialogRef<ProjectDialog, AdminProject>>(MatDialogRef);

  protected readonly form = inject(NonNullableFormBuilder).group({
    code: [this.project?.code ?? '', [Validators.required, Validators.pattern(/\S/)]],
    name: [this.project?.name ?? '', [Validators.required, Validators.minLength(2)]],
    group: [
      { value: this.project?.group ?? 'project', disabled: this.project?.is_head_office ?? false },
      Validators.required,
    ],
    status: [this.project?.status ?? 'active', Validators.required],
    client: [this.project?.client ?? ''],
    location_city: [this.project?.location_city ?? ''],
    start_date: [this.project?.start_date ?? ''],
    end_date: [this.project?.end_date ?? ''],
  });
  protected readonly startDate = toSignal(this.form.controls.start_date.valueChanges, {
    initialValue: this.form.controls.start_date.value,
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const payload = {
      code: v.code.trim(),
      name: v.name.trim(),
      group: v.group,
      status: v.status,
      client: v.client.trim() || null,
      location_city: v.location_city.trim() || null,
      start_date: v.start_date || null,
      end_date: v.end_date || null,
    };
    this.saving.set(true);
    this.error.set(null);
    const request = this.project
      ? this.gateway.update(this.project.id, payload)
      : this.gateway.create(payload);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        let shown = false;
        for (const key of Object.keys(payload) as (keyof typeof payload)[]) {
          if (fields[key]) {
            this.form.controls[key].setErrors({ server: fields[key] });
            this.form.controls[key].markAsTouched();
            shown = true;
          }
        }
        if (!shown) this.error.set(apiErrorMessage(err, 'Could not save the project.'));
      },
    });
  }
}
