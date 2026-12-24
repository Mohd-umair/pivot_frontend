import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroupDirective, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';

import { EmployeeDetails } from '../../../shared/employee/employee-details';
import { FieldError } from '../../../shared/forms/field-error';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { businessToday, displayDate } from '../../../shared/util/dates';
import { Employee } from '../../employees/employees.models';
import { HseGateway } from '../../hse/hse.gateway';
import { EMPTY_HSE_OPTIONS, PpeItemOption } from '../../hse/hse.models';
import { textOrNull } from '../../hse/profile/hse-base';
import { PpeWorkerItem } from '../ppe.models';

const MAX_LINES = 30;

/** The items one line may offer: all of them, minus those chosen on the other lines. */
export function itemsForLine(
  items: readonly PpeItemOption[],
  chosen: readonly string[],
  line: number,
): readonly PpeItemOption[] {
  const others = new Set(chosen.filter((id, i) => i !== line && id !== ''));
  return items.filter((item) => !others.has(item.id));
}

/**
 * "Give items" view of Issue PPE: the worker's details, then one line per item
 * (item, colour / size, quantity). Add more adds a line; an item chosen on one
 * line is not offered on the others. Everything is saved as one PPE issue.
 * The form also shows before a worker is chosen; only Save needs one.
 */
@Component({
  selector: 'app-ppe-give-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    EmployeeDetails,
    FieldError,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    ReactiveFormsModule,
    SelectSearch,
  ],
  template: `
    <app-card title="Give items">
      @if (employee(); as e) {
        <app-employee-details [employee]="e" />
      } @else {
        <p class="no-worker" [class.no-worker--missing]="workerMissing()" role="status">
          <mat-icon aria-hidden="true">person_search</mat-icon>
          {{
            workerMissing()
              ? 'Choose the worker first: search by name or employee number above.'
              : 'Search by name or employee number above. The worker’s details show here.'
          }}
        </p>
      }

      <form [formGroup]="form" (ngSubmit)="submit()">
        @if (error(); as message) {
          <div class="error-banner" role="alert">
            <mat-icon aria-hidden="true">error</mat-icon>
            {{ message }}
          </div>
        }

        <div formArrayName="items">
          @for (line of lines.controls; track line; let i = $index) {
            <div class="line" [formGroupName]="i">
              <mat-form-field subscriptSizing="dynamic">
                <mat-label>Item</mat-label>
                <mat-select formControlName="item">
                  @for (p of itemsFor(i); track p.id) {
                    <mat-option [value]="p.id">{{ p.name }}</mat-option>
                  }
                </mat-select>
                @if (employee()) {
                  <mat-hint>{{ lastGiven(line.controls.item.value) }}</mat-hint>
                }
                <mat-error appFieldError [messages]="{ required: 'Choose an item.' }" />
              </mat-form-field>
              @if (variantsOf(line.controls.item.value); as variants) {
                <mat-form-field subscriptSizing="dynamic">
                  <mat-label>Colour / size</mat-label>
                  <mat-select formControlName="variant">
                    @for (v of variants; track v.id) {
                      <mat-option [value]="v.id">{{ v.label }}</mat-option>
                    }
                  </mat-select>
                  <mat-error appFieldError [messages]="{ required: 'Choose a colour / size.' }" />
                </mat-form-field>
              } @else {
                <mat-form-field subscriptSizing="dynamic">
                  <mat-label>Size</mat-label>
                  <input matInput formControlName="size" maxlength="20" />
                  <mat-error appFieldError />
                </mat-form-field>
              }
              <mat-form-field subscriptSizing="dynamic">
                <mat-label>Quantity</mat-label>
                <input matInput type="number" min="1" max="50" formControlName="qty" />
                <mat-error appFieldError />
              </mat-form-field>
              <button
                mat-icon-button
                type="button"
                class="line__remove"
                (click)="lines.removeAt(i)"
                [disabled]="lines.length === 1"
                [attr.aria-label]="'Remove item ' + (i + 1)"
              >
                <mat-icon>close</mat-icon>
              </button>
            </div>
          }
        </div>

        @if (canAddMore()) {
          <button mat-stroked-button type="button" class="add" (click)="addMore()">
            <mat-icon>add</mat-icon>
            Add more
          </button>
        }

        <div class="details">
          <mat-form-field>
            <mat-label>Issued on</mat-label>
            <input matInput type="date" formControlName="issued_on" [max]="today" />
            <mat-error appFieldError="Enter the issue date." />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Reason</mat-label>
            <mat-select formControlName="reason">
              @for (r of options().ppe_reasons; track r.id) {
                <mat-option [value]="r.id">{{ r.name }}</mat-option>
              }
            </mat-select>
            <mat-error appFieldError="Choose why the PPE is given." />
          </mat-form-field>
          @if (reason()?.deducts) {
            <mat-form-field>
              <mat-label>Deduction amount (AED)</mat-label>
              <input
                matInput
                type="number"
                min="0"
                max="99999.99"
                step="0.01"
                formControlName="deduction_amount"
              />
              <mat-hint>{{
                reason()?.deduction_amount === null
                  ? 'The worker pays for this. Type the amount.'
                  : 'Empty = the usual ' + reason()?.deduction_amount + ' AED.'
              }}</mat-hint>
              <mat-error appFieldError />
            </mat-form-field>
          }
          <mat-form-field>
            <mat-label>Remarks</mat-label>
            <input matInput formControlName="remarks" maxlength="255" />
            <mat-error appFieldError />
          </mat-form-field>
        </div>

        @if (stillValid()) {
          <mat-checkbox formControlName="give_anyway">
            Give anyway (the worker's PPE above is still valid)
          </mat-checkbox>
        }

        <div class="save">
          <button mat-flat-button type="submit" [disabled]="saving()">
            {{ saving() ? 'Saving…' : 'Save' }}
          </button>
        </div>
      </form>
    </app-card>
  `,
  styles: `
    .no-worker {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0 0 16px;
      padding: 14px 16px;
      border: 1px dashed var(--app-card-border);
      border-radius: 8px;
      color: var(--mat-sys-on-surface-variant);
    }
    .no-worker mat-icon {
      flex-shrink: 0;
    }
    .no-worker--missing {
      border-color: var(--mat-sys-error);
      color: var(--mat-sys-error);
    }
    .line {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 2fr) 120px 40px;
      gap: 4px 12px;
      align-items: start;
      margin-bottom: 16px;
    }
    .line__remove {
      margin-top: 8px;
    }
    .add {
      margin-bottom: 16px;
    }
    .details {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 4px 12px;
      padding-top: 20px;
      border-top: 1px solid var(--app-card-border);
    }
    .save {
      display: flex;
      justify-content: flex-end;
      margin-top: 8px;
    }
    /* Phone: the item gets its own row, so its name can be read. */
    @media (max-width: 600px) {
      .line {
        grid-template-columns: minmax(0, 1fr) 96px 40px;
        row-gap: 12px;
      }
      .line > :first-child {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class PpeGiveForm {
  private readonly gateway = inject(HseGateway);
  private readonly fb = inject(FormBuilder).nonNullable;

  /** The chosen worker's id. Another worker starts an empty form; the first one keeps what was typed. */
  readonly employeeId = input<string | null>(null);
  /** The worker once loaded; null = nobody chosen yet. */
  readonly employee = input<Employee | null>(null);
  /** What the worker already holds: shown under each chosen item. */
  readonly status = input<readonly PpeWorkerItem[]>([]);
  readonly saved = output();

  protected readonly today = businessToday();
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The API said an item is still valid: offer "Give anyway". */
  protected readonly stillValid = signal(false);
  /** Save was pressed before a worker was chosen. */
  protected readonly workerMissing = signal(false);
  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );

  protected readonly form = this.fb.group({
    items: this.fb.array([this.newLine()]),
    issued_on: [this.today, Validators.required],
    reason: ['', Validators.required],
    deduction_amount: [null as number | null, [Validators.min(0), Validators.max(99999.99)]],
    remarks: [''],
    give_anyway: [false],
  });
  protected readonly lines = this.form.controls.items;

  private readonly reasonId = toSignal(this.form.controls.reason.valueChanges, {
    initialValue: '',
  });
  protected readonly reason = computed(
    () => this.options().ppe_reasons.find((r) => r.id === this.reasonId()) ?? null,
  );

  /** The item id of every line, kept up to date while the user chooses. */
  private readonly lineValues = toSignal(this.lines.valueChanges, {
    initialValue: this.lines.value,
  });
  private readonly chosen = computed(() => this.lineValues().map((l) => l.item ?? ''));

  /** Add more shows once every line has an item and at least one item is left. */
  protected readonly canAddMore = computed(() => {
    const chosen = this.chosen();
    return (
      chosen.every((id) => id !== '') &&
      chosen.length < Math.min(MAX_LINES, this.options().ppe_items.length)
    );
  });

  private readonly formDirective = viewChild.required(FormGroupDirective);
  private lastEmployeeId: string | null = null;

  constructor() {
    effect(() => {
      const id = this.employeeId();
      if (id === this.lastEmployeeId) return;
      if (this.lastEmployeeId !== null) this.startAgain();
      this.lastEmployeeId = id;
      this.workerMissing.set(false);
    });
  }

  protected itemsFor(line: number): readonly PpeItemOption[] {
    return itemsForLine(this.options().ppe_items, this.chosen(), line);
  }

  /** The item's colours / sizes, or null when it has none (a free Size box then). */
  protected variantsOf(itemId: string): PpeItemOption['variants'] | null {
    const variants = this.options().ppe_items.find((i) => i.id === itemId)?.variants ?? [];
    return variants.length > 0 ? variants : null;
  }

  protected lastGiven(itemId: string): string {
    if (!itemId) return '';
    const last = this.status().find((s) => s.item.id === itemId)?.last;
    if (!last) return 'Never given';
    const until = last.expires_on ? `valid until ${displayDate(last.expires_on)}` : 'no expiry';
    return `Last given ${displayDate(last.issued_on)}, ${until}`;
  }

  protected addMore(): void {
    this.lines.push(this.newLine());
  }

  private newLine() {
    const line = this.fb.group({
      item: ['', Validators.required],
      variant: [''],
      size: [''],
      qty: [1, [Validators.required, Validators.min(1), Validators.max(50)]],
    });
    // Another item: the old colour / size no longer applies, and it is a must when the item has any.
    line.controls.item.valueChanges.subscribe((id) => {
      const variant = line.controls.variant;
      variant.setValidators(this.variantsOf(id) ? Validators.required : null);
      variant.reset('');
      line.controls.size.reset('');
    });
    return line;
  }

  /** One empty line, today's date and no messages. */
  private startAgain(): void {
    this.lines.clear();
    this.lines.push(this.newLine());
    this.formDirective().resetForm(); // also forgets that Save was pressed
    this.error.set(null);
    this.stillValid.set(false);
    this.saving.set(false);
  }

  protected submit(): void {
    this.clearServerErrors();
    this.form.markAllAsTouched();
    const employee = this.employee();
    this.workerMissing.set(!employee);
    if (!employee || this.form.invalid || this.saving()) return;

    const v = this.form.getRawValue();
    const deducts = this.reason()?.deducts ?? false;
    this.saving.set(true);
    this.error.set(null);
    this.gateway
      .addRecord(employee.id, 'ppe-issues', {
        issue_type: 'new',
        issued_on: v.issued_on,
        reason: v.reason,
        deduction_amount:
          deducts && v.deduction_amount !== null ? Number(v.deduction_amount) : null,
        remarks: textOrNull(v.remarks),
        give_anyway: v.give_anyway,
        items: v.items.map((l) => {
          const variant = this.variantsOf(l.item)?.find((x) => x.id === l.variant) ?? null;
          return {
            item: l.item,
            variant: variant?.id ?? null,
            qty: Number(l.qty),
            size: variant ? variant.size : textOrNull(l.size),
          };
        }),
      })
      .subscribe({
        next: () => {
          this.startAgain();
          this.saved.emit();
        },
        error: (err: unknown) => {
          const fields = apiFieldErrors(err);
          const unmatched = applyServerErrors(this.form, fields);
          this.stillValid.set(Object.values(fields).some((m) => m.startsWith('Still valid')));
          this.error.set(
            unmatched[0] ?? (Object.keys(fields).length ? null : apiErrorMessage(err)),
          );
          this.saving.set(false);
        },
      });
  }

  /** Messages from the last save must not block the next one (e.g. after ticking Give anyway). */
  private clearServerErrors(): void {
    const { items, ...rest } = this.form.controls;
    const controls = [
      ...Object.values(rest),
      ...items.controls.flatMap((l) => Object.values(l.controls)),
    ];
    for (const control of controls) control.updateValueAndValidity({ emitEvent: false });
  }
}
