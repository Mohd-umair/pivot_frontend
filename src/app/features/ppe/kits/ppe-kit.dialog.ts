import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { catchError, of } from 'rxjs';

import { FieldError } from '../../../shared/forms/field-error';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { HseGateway } from '../../hse/hse.gateway';
import { EMPTY_HSE_OPTIONS, PpeItemOption } from '../../hse/hse.models';
import { PpeGateway } from '../ppe.gateway';
import { PpeKit } from '../ppe.models';

const MAX_LINES = 30;

/** New standard kit (no data) or edit one: Kit name, its items and Active. */
@Component({
  selector: 'app-ppe-kit-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>{{ kit ? 'Edit kit' : 'New kit' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Kit name</mat-label>
            <input matInput formControlName="name" maxlength="100" required />
            <mat-hint>For example "New worker" or "Steel fixer".</mat-hint>
            <mat-error appFieldError="Type the kit name." />
          </mat-form-field>

          <p class="lines-title">Items</p>
          <div formArrayName="items" class="lines">
            @for (line of form.controls.items.controls; track line; let i = $index) {
              <div class="line" [formGroupName]="i">
                <mat-form-field>
                  <mat-label>Item</mat-label>
                  <mat-select formControlName="item">
                    @for (p of items(); track p.id) {
                      <mat-option [value]="p.id">{{ p.name }}</mat-option>
                    }
                  </mat-select>
                  <mat-error appFieldError="Choose the item." />
                </mat-form-field>
                <mat-form-field>
                  <mat-label>Colour / size</mat-label>
                  <mat-select formControlName="variant">
                    <mat-option value="">Choose when giving</mat-option>
                    @for (v of variantsOf(line.controls.item.value); track v.id) {
                      <mat-option [value]="v.id">{{ v.label }}</mat-option>
                    }
                  </mat-select>
                  <mat-error appFieldError />
                </mat-form-field>
                <mat-form-field>
                  <mat-label>Qty</mat-label>
                  <input matInput type="number" min="1" max="50" formControlName="qty" />
                  <mat-error appFieldError="1 to 50" />
                </mat-form-field>
                <button
                  mat-icon-button
                  type="button"
                  class="line__remove"
                  (click)="removeLine(i)"
                  [disabled]="form.controls.items.length === 1"
                  [attr.aria-label]="'Remove item ' + (i + 1)"
                >
                  <mat-icon>close</mat-icon>
                </button>
              </div>
            }
          </div>
          @if (form.controls.items.length < maxLines) {
            <button mat-button type="button" class="self-start" (click)="addLine()">
              <mat-icon>add</mat-icon>
              Add item
            </button>
          }
          <mat-slide-toggle class="mt-3" formControlName="is_active">Active</mat-slide-toggle>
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
    .lines-title {
      margin: 4px 0 8px;
      font: 600 13px/20px var(--app-font);
    }
    .lines {
      display: flex;
      flex-direction: column;
    }
    .line {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 190px 76px 40px;
      gap: 8px;
      align-items: start;
    }
    .line__remove {
      margin-top: 8px;
    }
    /* Phone: the item gets its own row, so its name can be read. */
    @media (max-width: 600px) {
      .line {
        grid-template-columns: minmax(0, 1fr) 76px 40px;
      }
      .line > :first-child {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class PpeKitDialog {
  protected readonly kit = inject<PpeKit | null>(MAT_DIALOG_DATA);
  private readonly gateway = inject(PpeGateway);
  private readonly ref = inject<MatDialogRef<PpeKitDialog, PpeKit>>(MatDialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly maxLines = MAX_LINES;

  private readonly options = toSignal(
    inject(HseGateway)
      .options()
      .pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );
  protected readonly items = computed(() => this.options().ppe_items);

  protected readonly form = this.fb.group({
    name: [this.kit?.name ?? '', [Validators.required, Validators.maxLength(100)]],
    is_active: [this.kit?.is_active ?? true],
    items: this.fb.array(
      (this.kit?.items.length
        ? this.kit.items.map((l) => ({
            item: l.item?.id ?? '',
            variant: l.variant?.id ?? '',
            qty: l.qty,
          }))
        : [null]
      ).map((l) => this.line(l)),
    ),
  });

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected variantsOf(itemId: string): PpeItemOption['variants'] {
    return this.items().find((i) => i.id === itemId)?.variants ?? [];
  }

  private line(l: { item: string; variant: string; qty: number } | null) {
    const group = this.fb.group({
      item: [l?.item ?? '', Validators.required],
      variant: [l?.variant ?? ''],
      qty: [l?.qty ?? 1, [Validators.required, Validators.min(1), Validators.max(50)]],
    });
    // Another item: its colours / sizes no longer apply.
    group.controls.item.valueChanges.subscribe(() => group.controls.variant.setValue(''));
    return group;
  }

  protected addLine(): void {
    this.form.controls.items.push(this.line(null));
  }

  protected removeLine(index: number): void {
    this.form.controls.items.removeAt(index);
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const payload = {
      name: v.name.trim(),
      is_active: v.is_active,
      items: v.items.map((l) => ({ item: l.item, variant: l.variant || null, qty: Number(l.qty) })),
    };
    this.saving.set(true);
    this.error.set(null);
    const request = this.kit
      ? this.gateway.updateKit(this.kit.id, payload)
      : this.gateway.createKit(payload);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        let shown = false;
        if (fields['name']) {
          this.form.controls.name.setErrors({ server: fields['name'] });
          shown = true;
        }
        this.form.controls.items.controls.forEach((line, i) => {
          for (const key of ['item', 'variant', 'qty'] as const) {
            const message = fields[`items.${i}.${key}`];
            if (message) {
              line.controls[key].setErrors({ server: message });
              shown = true;
            }
          }
        });
        if (!shown) this.error.set(apiErrorMessage(err, 'Could not save the kit.'));
      },
    });
  }
}
