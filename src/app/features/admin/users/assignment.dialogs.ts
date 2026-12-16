import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { startWith } from 'rxjs';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { UsersGateway } from '../admin.gateways';
import { AccessOptions, RoleAssignment } from '../admin.models';
import { ProjectLabelPipe } from '../../../shared/util/project-label';

/** End date must not be before the start date (both optional, yyyy-mm-dd compare lexically). */
function datesInOrder(group: AbstractControl): ValidationErrors | null {
  const from = group.get('valid_from')?.value as string;
  const to = group.get('valid_to')?.value as string;
  return from && to && to < from ? { order: true } : null;
}

/** Start / end date pair bound to `valid_from` / `valid_to` of the given group. */
@Component({
  selector: 'app-date-range-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="grid grid-cols-2 gap-3" [formGroup]="group()">
      <mat-form-field>
        <mat-label>Starts</mat-label>
        <input matInput type="date" formControlName="valid_from" />
        <mat-hint>Empty = from today</mat-hint>
      </mat-form-field>
      <mat-form-field>
        <mat-label>Ends</mat-label>
        <input matInput type="date" formControlName="valid_to" />
        <mat-hint>Empty = no end date</mat-hint>
      </mat-form-field>
    </div>
    @if (group().hasError('order')) {
      <p class="m-0 mt-1 text-sm" style="color: var(--mat-sys-error)" role="alert">
        The end date must be on or after the start date.
      </p>
    }
  `,
})
export class DateRangeFields {
  readonly group = input.required<FormGroup>();
}

export interface GrantRoleData {
  readonly userId: string;
  readonly userName: string;
  readonly options: AccessOptions;
}

@Component({
  selector: 'app-grant-role-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ProjectLabelPipe,
    ReactiveFormsModule,
    DateRangeFields,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>Grant a role to {{ data.userName }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        @if (error()) {
          <p role="alert" class="m-0 mb-4 text-sm" style="color: var(--mat-sys-error)">
            {{ error() }}
          </p>
        }
        <mat-form-field class="w-full">
          <mat-label>Role</mat-label>
          <mat-select formControlName="role" required>
            @for (r of activeRoles(); track r.id) {
              <mat-option [value]="r.id">
                <span class="role-dot" [style.background]="r.colour" aria-hidden="true"></span>
                {{ r.name }}
                <span class="muted"> · {{ r.permissions_count }} permissions</span>
              </mat-option>
            }
          </mat-select>
          @if (form.controls.role.invalid) {
            <mat-error>Choose a role.</mat-error>
          }
        </mat-form-field>

        <fieldset class="scope">
          <legend>Where does it apply?</legend>
          <mat-radio-group formControlName="scope" class="flex flex-col gap-1">
            <mat-radio-button value="all">All projects (company-wide)</mat-radio-button>
            <mat-radio-button value="project" [disabled]="selectedRole()?.is_system ?? false"
              >One project</mat-radio-button
            >
          </mat-radio-group>
          @if (selectedRole()?.is_system) {
            <p class="m-0 mt-1 text-sm muted">This role can only be granted on all projects.</p>
          }
        </fieldset>

        @if (form.controls.scope.value === 'project') {
          <mat-form-field class="w-full">
            <mat-label>Project</mat-label>
            <mat-select formControlName="project">
              @for (p of data.options.projects; track p.id) {
                <mat-option [value]="p.id">{{ p | projectLabel }}</mat-option>
              }
            </mat-select>
            @if (form.controls.project.invalid) {
              <mat-error>Choose a project.</mat-error>
            }
          </mat-form-field>
        }

        <app-date-range-fields [group]="form" />
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Grant role</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .scope {
      margin: 0 0 16px;
      padding: 0;
      border: 0;
    }
    .scope legend {
      margin-bottom: 4px;
      font-size: 13px;
      font-weight: 500;
    }
    .role-dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      margin-right: 6px;
      border-radius: 50%;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class GrantRoleDialog {
  protected readonly data = inject<GrantRoleData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(UsersGateway);
  private readonly ref = inject<MatDialogRef<GrantRoleDialog, RoleAssignment>>(MatDialogRef);

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      role: ['', Validators.required],
      scope: ['project' as 'all' | 'project'],
      project: [''],
      valid_from: [''],
      valid_to: [''],
    },
    { validators: datesInOrder },
  );
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly activeRoles = computed(() =>
    this.data.options.roles.filter((r) => r.is_active),
  );
  private readonly roleId = toSignal(
    this.form.controls.role.valueChanges.pipe(startWith(this.form.controls.role.value)),
  );
  protected readonly selectedRole = computed(() =>
    this.data.options.roles.find((r) => r.id === this.roleId()),
  );

  constructor() {
    this.form.controls.role.valueChanges.subscribe((id) => {
      const role = this.data.options.roles.find((r) => r.id === id);
      if (role?.is_system) this.form.controls.scope.setValue('all');
    });
  }

  protected submit(): void {
    const v = this.form.getRawValue();
    const needsProject = v.scope === 'project';
    this.form.controls.project.setErrors(needsProject && !v.project ? { required: true } : null);
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.gateway
      .grant(this.data.userId, {
        role: v.role,
        project: needsProject ? v.project : null,
        valid_from: v.valid_from || null,
        valid_to: v.valid_to || null,
      })
      .subscribe({
        next: (a) => this.ref.close(a),
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(apiErrorMessage(err, 'Could not grant the role.'));
        },
      });
  }
}

export interface AssignmentDatesData {
  readonly userId: string;
  readonly assignment: RoleAssignment;
}

@Component({
  selector: 'app-assignment-dates-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ProjectLabelPipe,
    ReactiveFormsModule,
    DateRangeFields,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>When is "{{ data.assignment.role.name }}" in force?</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <p class="m-0 mb-4 text-sm" style="color: var(--mat-sys-on-surface-variant)">
          Scope:
          {{ data.assignment.project ? (data.assignment.project | projectLabel) : 'All projects' }}.
          To change the role or scope, remove this assignment and grant a new one.
        </p>
        @if (error()) {
          <p role="alert" class="m-0 mb-4 text-sm" style="color: var(--mat-sys-error)">
            {{ error() }}
          </p>
        }
        <app-date-range-fields [group]="form" />
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Save dates</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class AssignmentDatesDialog {
  protected readonly data = inject<AssignmentDatesData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(UsersGateway);
  private readonly ref = inject<MatDialogRef<AssignmentDatesDialog, RoleAssignment>>(MatDialogRef);

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      valid_from: [this.data.assignment.valid_from ?? ''],
      valid_to: [this.data.assignment.valid_to ?? ''],
    },
    { validators: datesInOrder },
  );
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    this.gateway
      .changeDates(this.data.userId, this.data.assignment.id, {
        valid_from: v.valid_from || null,
        valid_to: v.valid_to || null,
      })
      .subscribe({
        next: (a) => this.ref.close(a),
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(apiErrorMessage(err, 'Could not save the dates.'));
        },
      });
  }
}
