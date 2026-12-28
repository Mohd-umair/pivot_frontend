import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { FieldError } from '../../shared/forms/field-error';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../shared/http/api-error';
import { projectLabel } from '../../shared/util/project-label';
import { ManpowerGateway } from './manpower.gateway';
import { ManpowerOptions, SupplierWorker } from './manpower.models';
import { startProject } from './zone.dialog';

export interface SupplierWorkerDialogData {
  /** The worker to change; null to add one. */
  readonly worker: SupplierWorker | null;
  readonly options: ManpowerOptions;
  /** Filled in for a new worker. */
  readonly project: string | null;
  readonly punchNo: string;
}

/** Add a worker of a labour supplier, or change one. */
@Component({
  selector: 'app-supplier-worker-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.worker ? 'Edit supplier worker' : 'Add supplier worker' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Project</mat-label>
            <mat-select formControlName="project">
              @for (p of data.options.projects; track p.id) {
                <mat-option [value]="p.id">{{ label(p) }}</mat-option>
              }
            </mat-select>
            <mat-hint>Where the worker works now.</mat-hint>
            <mat-error appFieldError="Choose the project." />
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Punch number</mat-label>
              <input matInput formControlName="punch_no" maxlength="30" autocomplete="off" />
              <mat-error
                appFieldError
                [messages]="{ required: 'Type the number the worker punches with.' }"
              />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Name</mat-label>
              <input matInput formControlName="name" maxlength="150" autocomplete="off" />
              <mat-error appFieldError [messages]="{ required: 'Type the name of the worker.' }" />
            </mat-form-field>
          </div>
          <mat-form-field>
            <mat-label>Supplier</mat-label>
            <input
              matInput
              formControlName="supplier"
              maxlength="150"
              [matAutocomplete]="suppliers"
            />
            <mat-autocomplete #suppliers="matAutocomplete">
              @for (name of supplierMatches(); track name) {
                <mat-option [value]="name">{{ name }}</mat-option>
              }
            </mat-autocomplete>
            <mat-hint>Pick one from the list, or type a new supplier.</mat-hint>
            <mat-error appFieldError [messages]="{ required: 'Type the name of the supplier.' }" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Trade (optional)</mat-label>
            <input matInput formControlName="trade" maxlength="100" [matAutocomplete]="trades" />
            <mat-autocomplete #trades="matAutocomplete">
              @for (name of tradeMatches(); track name) {
                <mat-option [value]="name">{{ name }}</mat-option>
              }
            </mat-autocomplete>
            <mat-hint>For example Carpenter.</mat-hint>
            <mat-error appFieldError />
          </mat-form-field>
          @if (data.worker) {
            <mat-form-field>
              <mat-label>Status</mat-label>
              <mat-select formControlName="is_active">
                <mat-option [value]="true">Working</mat-option>
                <mat-option [value]="false">Left</mat-option>
              </mat-select>
            </mat-form-field>
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : data.worker ? 'Save' : 'Add worker' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
})
export class SupplierWorkerDialog {
  protected readonly data = inject<SupplierWorkerDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ManpowerGateway);
  private readonly ref = inject<MatDialogRef<SupplierWorkerDialog, SupplierWorker>>(MatDialogRef);
  protected readonly label = projectLabel;

  protected readonly form = inject(NonNullableFormBuilder).group({
    project: [
      startProject(this.data.worker, this.data.options.projects, this.data.project),
      Validators.required,
    ],
    punch_no: [this.data.worker?.punch_no ?? this.data.punchNo, [Validators.required]],
    name: [this.data.worker?.name ?? '', [Validators.required, Validators.pattern(/\S/)]],
    supplier: [
      this.data.worker?.supplier.name ?? '',
      [Validators.required, Validators.pattern(/\S/)],
    ],
    trade: [this.data.worker?.trade ?? ''],
    is_active: [this.data.worker?.is_active ?? true],
  });
  private readonly supplierText = toSignal(this.form.controls.supplier.valueChanges, {
    initialValue: '',
  });
  private readonly tradeText = toSignal(this.form.controls.trade.valueChanges, {
    initialValue: '',
  });
  protected readonly supplierMatches = computed(() =>
    matches(
      this.data.options.suppliers.map((s) => s.name),
      this.supplierText(),
    ),
  );
  protected readonly tradeMatches = computed(() =>
    matches(this.data.options.trades, this.tradeText()),
  );

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const payload = {
      project: v.project,
      punch_no: v.punch_no.trim(),
      name: v.name.trim(),
      supplier: v.supplier.trim(),
      trade: v.trade.trim() || null,
      is_active: v.is_active,
    };
    this.saving.set(true);
    this.error.set(null);
    const request = this.data.worker
      ? this.gateway.updateWorker(this.data.worker.id, payload)
      : this.gateway.createWorker(payload);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        const left = applyServerErrors(this.form, fields);
        if (left.length > 0) this.error.set(left.join(' '));
        else if (Object.keys(fields).length === 0) {
          this.error.set(apiErrorMessage(err, 'Could not save the worker.'));
        }
      },
    });
  }
}

function matches(names: readonly string[], text: string): readonly string[] {
  const part = text.trim().toLowerCase();
  return names.filter((n) => n.toLowerCase().includes(part)).slice(0, 20);
}
