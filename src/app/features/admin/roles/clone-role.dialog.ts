import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import { apiErrorMessage } from '../../../shared/http/api-error';
import { RolesGateway } from '../admin.gateways';
import { Role } from '../admin.models';
import { FieldError } from '../../../shared/forms/field-error';

export interface CloneRoleData {
  readonly source: Role;
}

@Component({
  selector: 'app-clone-role-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title>Clone {{ data.source.name }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <p class="m-0 mb-4 text-sm" style="color: var(--mat-sys-on-surface-variant)">
          The new role starts with the same permissions. Nobody is assigned to it yet.
        </p>
        @if (error()) {
          <p role="alert" class="m-0 mb-4 text-sm" style="color: var(--mat-sys-error)">
            {{ error() }}
          </p>
        }
        <mat-form-field class="w-full">
          <mat-label>New role name</mat-label>
          <input
            matInput
            formControlName="name"
            maxlength="100"
            autocomplete="off"
            cdkFocusInitial
          />
          <mat-error appFieldError="2 to 100 characters." />
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Clone</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class CloneRoleDialog {
  protected readonly data = inject<CloneRoleData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(RolesGateway);
  private readonly ref = inject<MatDialogRef<CloneRoleDialog, Role>>(MatDialogRef);

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [
      `${this.data.source.name} (copy)`.slice(0, 100),
      [Validators.required, Validators.minLength(2), Validators.maxLength(100)],
    ],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.gateway.clone(this.data.source.id, this.form.controls.name.value.trim()).subscribe({
      next: (role) => this.ref.close(role),
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Could not clone the role.'));
      },
    });
  }
}
