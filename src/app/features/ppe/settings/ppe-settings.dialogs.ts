import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

import { Observable } from 'rxjs';

import { FieldError } from '../../../shared/forms/field-error';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { PpeGateway } from '../ppe.gateway';
import {
  PPE_CATEGORIES,
  PPE_UNITS,
  PpeCategory,
  PpeItem,
  PpeItemVariant,
  PpeUnit,
  SavedPpeItem,
} from '../ppe.models';

/** Empty text box -> null, so the API stores "not set" rather than "". */
function orNull(value: string): string | null {
  const v = value.trim();
  return v === '' ? null : v;
}

/** New item (no data) or edit one item: name, unit, validity, active. */
@Component({
  selector: 'app-ppe-item-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ item ? 'Edit item' : 'New item' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content class="grid gap-1">
        @if (error()) {
          <p role="alert" class="m-0 mb-3 text-sm" style="color: var(--mat-sys-error)">
            {{ error() }}
          </p>
        }
        <mat-form-field class="w-full">
          <mat-label>Name</mat-label>
          <input matInput formControlName="name" maxlength="150" required />
          <mat-error appFieldError="Type the item name." />
        </mat-form-field>
        <mat-form-field class="w-full">
          <mat-label>Unit</mat-label>
          <mat-select formControlName="unit" required>
            @for (u of units; track u.value) {
              <mat-option [value]="u.value">{{ u.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="w-full" subscriptSizing="dynamic">
          <mat-label>Validity (days)</mat-label>
          <input matInput type="number" min="1" max="3650" formControlName="validity_days" />
          <mat-hint>For example 180 for six months. Leave empty if it never expires.</mat-hint>
          <mat-error appFieldError="Enter a number from 1 to 3650, or leave it empty." />
        </mat-form-field>
        @if (item) {
          <div class="mt-2">
            <mat-checkbox
              formControlName="apply_to_given"
              aria-describedby="ppe-apply-to-given-hint"
            >
              Also apply to items already given
            </mat-checkbox>
            <p
              id="ppe-apply-to-given-hint"
              class="m-0 pl-10 text-sm"
              style="color: var(--mat-sys-on-surface-variant)"
            >
              Tick to work out their expiry date again with this validity, from the day each was
              given. If not ticked, they keep the expiry date they have now.
            </p>
          </div>
        }
        <mat-slide-toggle class="mt-3" formControlName="is_active">Active</mat-slide-toggle>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Save</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class PpeItemDialog {
  protected readonly item = inject<PpeItem | null>(MAT_DIALOG_DATA);
  private readonly gateway = inject(PpeGateway);
  private readonly ref = inject<MatDialogRef<PpeItemDialog, PpeItem | SavedPpeItem>>(MatDialogRef);
  protected readonly units = PPE_UNITS;
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [this.item?.name ?? '', [Validators.required, Validators.maxLength(150)]],
    unit: [this.item?.unit ?? ('NOS' as PpeUnit), [Validators.required]],
    // A number box gives a number, or null when empty.
    validity_days: [
      this.item?.validity_days ?? (null as number | null),
      [Validators.min(1), Validators.max(3650)],
    ],
    is_active: [this.item?.is_active ?? true],
    apply_to_given: [false],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const { apply_to_given, ...v } = this.form.getRawValue();
    const payload = { ...v, name: v.name.trim() };
    this.saving.set(true);
    this.error.set(null);
    const request: Observable<PpeItem | SavedPpeItem> = this.item
      ? this.gateway.updateItem(this.item.id, { ...payload, apply_to_given })
      : this.gateway.createItem(payload);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        let shown = false;
        for (const key of ['name', 'unit', 'validity_days'] as const) {
          if (fields[key]) {
            this.form.controls[key].setErrors({ server: fields[key] });
            shown = true;
          }
        }
        if (!shown) this.error.set(apiErrorMessage(err, 'Could not save the item.'));
      },
    });
  }
}

export interface PpeVariantDialogData {
  readonly item: PpeItem;
  /** Absent = new variant. */
  readonly variant?: PpeItemVariant;
}

/** Add or edit one colour / size / category of an item, with its ERP item code. */
@Component({
  selector: 'app-ppe-variant-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ data.variant ? 'Edit variant' : 'Add variant' }}: {{ data.item.name }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content class="grid gap-1">
        @if (error()) {
          <p role="alert" class="m-0 mb-3 text-sm" style="color: var(--mat-sys-error)">
            {{ error() }}
          </p>
        }
        <p class="m-0 mb-3 text-sm" style="color: var(--mat-sys-on-surface-variant)">
          Leave a box empty if it does not apply.
        </p>
        <mat-form-field class="w-full">
          <mat-label>Colour</mat-label>
          <input matInput formControlName="colour" maxlength="30" />
        </mat-form-field>
        <mat-form-field class="w-full">
          <mat-label>Size</mat-label>
          <input matInput formControlName="size" maxlength="10" />
        </mat-form-field>
        <mat-form-field class="w-full">
          <mat-label>For</mat-label>
          <mat-select formControlName="category">
            <mat-option [value]="null">Anyone</mat-option>
            @for (c of categories; track c.value) {
              <mat-option [value]="c.value">{{ c.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field class="w-full">
          <mat-label>ERP item code</mat-label>
          <input matInput formControlName="erp_item_code" maxlength="20" />
          <mat-error appFieldError />
        </mat-form-field>
        <mat-slide-toggle formControlName="is_active">Active</mat-slide-toggle>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Save</button>
      </mat-dialog-actions>
    </form>
  `,
})
export class PpeVariantDialog {
  protected readonly data = inject<PpeVariantDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(PpeGateway);
  private readonly ref = inject<MatDialogRef<PpeVariantDialog, PpeItemVariant>>(MatDialogRef);
  protected readonly categories = PPE_CATEGORIES;
  protected readonly form = inject(NonNullableFormBuilder).group({
    colour: [this.data.variant?.colour ?? ''],
    size: [this.data.variant?.size ?? ''],
    category: [this.data.variant?.category ?? (null as PpeCategory | null)],
    erp_item_code: [this.data.variant?.erp_item_code ?? ''],
    is_active: [this.data.variant?.is_active ?? true],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    if (this.saving()) return;
    const v = this.form.getRawValue();
    const payload = {
      colour: orNull(v.colour),
      size: orNull(v.size),
      category: v.category,
      erp_item_code: orNull(v.erp_item_code),
      is_active: v.is_active,
    };
    const { item, variant } = this.data;
    this.saving.set(true);
    this.error.set(null);
    const request = variant
      ? this.gateway.updateVariant(item.id, variant.id, payload)
      : this.gateway.createVariant(item.id, payload);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const code = apiFieldErrors(err)['erp_item_code'];
        if (code) this.form.controls.erp_item_code.setErrors({ server: code });
        else this.error.set(apiErrorMessage(err, 'Could not save the variant.'));
      },
    });
  }
}
