import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';

import { ProjectContextService } from '../../../core/project/project-context.service';
import { FieldError } from '../../../shared/forms/field-error';
import { DateInput } from '../../../shared/forms/date-input';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { businessToday } from '../../../shared/util/dates';
import { projectLabel } from '../../../shared/util/project-label';
import { HseGateway } from '../../hse/hse.gateway';
import { EMPTY_HSE_OPTIONS, PpeItemOption } from '../../hse/hse.models';
import { PpeGateway } from '../ppe.gateway';
import { PpeAllotment } from '../ppe.models';

export interface PpeAllotmentDialogData {
  /** The allotment to change; null for a new one. */
  readonly allotment: PpeAllotment | null;
  /** Project picked in the top bar, used for a new allotment. */
  readonly project: string | null;
}

const MAX_LINES = 100;

/** New allotment, or change one: project, date, reference, remarks and the lines sent. */
@Component({
  selector: 'app-ppe-allotment-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.allotment ? 'Edit allotment' : 'New allotment' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <mat-form-field>
            <mat-label>Project</mat-label>
            <mat-select formControlName="project">
              @for (p of projects(); track p.id) {
                <mat-option [value]="p.id">{{ label(p) }}</mat-option>
              }
            </mat-select>
            <mat-error appFieldError="Choose the project the PPE goes to." />
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Date</mat-label>
              <input matInput type="date" formControlName="allotted_on" [max]="today" />
              <mat-error
                appFieldError
                [messages]="{ required: 'Enter the date the PPE was sent.' }"
              />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Reference</mat-label>
              <input matInput formControlName="reference" maxlength="50" />
              <mat-hint>Delivery note or MR number</mat-hint>
              <mat-error appFieldError />
            </mat-form-field>
          </div>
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
                    <mat-option value="">Not set</mat-option>
                    @for (v of variantsOf(line.controls.item.value); track v.id) {
                      <mat-option [value]="v.id">{{ v.label }}</mat-option>
                    }
                  </mat-select>
                  <mat-error appFieldError />
                </mat-form-field>
                <mat-form-field>
                  <mat-label>Quantity</mat-label>
                  <input matInput type="number" min="1" max="100000" formControlName="qty" />
                  <mat-error appFieldError="1 to 100,000" />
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
          <mat-form-field>
            <mat-label>Remarks</mat-label>
            <input matInput formControlName="remarks" maxlength="255" />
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
      grid-template-columns: minmax(0, 1fr) 170px 100px 40px;
      gap: 8px;
      align-items: start;
    }
    .line__remove {
      margin-top: 8px;
    }
    /* Phone: the item gets its own row, so its name can be read. */
    @media (max-width: 600px) {
      .line {
        grid-template-columns: minmax(0, 1fr) 100px 40px;
      }
      .line > :first-child {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class PpeAllotmentDialog {
  protected readonly data = inject<PpeAllotmentDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(PpeGateway);
  private readonly ref = inject<MatDialogRef<PpeAllotmentDialog, PpeAllotment>>(MatDialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly projects = inject(ProjectContextService).projects;
  protected readonly label = projectLabel;
  protected readonly today = businessToday();
  protected readonly maxLines = MAX_LINES;

  private readonly options = toSignal(
    inject(HseGateway)
      .options()
      .pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );
  protected readonly items = computed(() => this.options().ppe_items);

  protected readonly form = this.fb.group({
    project: [this.data.allotment?.project?.id ?? this.data.project ?? '', Validators.required],
    allotted_on: [this.data.allotment?.allotted_on ?? this.today, Validators.required],
    reference: [this.data.allotment?.reference ?? '', Validators.maxLength(50)],
    remarks: [this.data.allotment?.remarks ?? '', Validators.maxLength(255)],
    items: this.fb.array(
      (this.data.allotment?.items.length
        ? this.data.allotment.items.map((l) => ({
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
      qty: [l?.qty ?? 1, [Validators.required, Validators.min(1), Validators.max(100000)]],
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
      project: v.project,
      allotted_on: v.allotted_on,
      reference: v.reference.trim() || null,
      remarks: v.remarks.trim() || null,
      items: v.items.map((l) => ({ item: l.item, variant: l.variant || null, qty: Number(l.qty) })),
    };
    this.saving.set(true);
    this.error.set(null);
    const request = this.data.allotment
      ? this.gateway.updateAllotment(this.data.allotment.id, payload)
      : this.gateway.createAllotment(payload);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        let shown = false;
        for (const key of ['project', 'allotted_on', 'reference', 'remarks'] as const) {
          if (fields[key]) {
            this.form.controls[key].setErrors({ server: fields[key] });
            shown = true;
          }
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
        if (!shown) this.error.set(apiErrorMessage(err, 'Could not save the allotment.'));
      },
    });
  }
}
