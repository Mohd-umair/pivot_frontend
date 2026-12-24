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
import {
  FormBuilder,
  FormControl,
  FormGroup,
  FormGroupDirective,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';

import { FieldError } from '../../../shared/forms/field-error';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { Pill, Tone } from '../../../shared/ui/pill';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { businessToday, displayDate } from '../../../shared/util/dates';
import { Employee } from '../../employees/employees.models';
import { HseGateway } from '../../hse/hse.gateway';
import { EMPTY_HSE_OPTIONS, PpeItemOption } from '../../hse/hse.models';
import { textOrNull } from '../../hse/profile/hse-base';
import { PpeWorkerItem } from '../ppe.models';

const MAX_LINES = 30;
const MAX_QTY = 50;
/** An item with more codes than this shows the first one and how many more there are. */
const MAX_CODES = 3;

/** One item to give: its colour / size and quantity. */
type Line = FormGroup<{
  item: FormControl<string>;
  variant: FormControl<string>;
  size: FormControl<string>;
  qty: FormControl<number>;
}>;

/** "Labour, 42 (010622010079)"; a colour / size without an ERP code has no brackets. */
export function variantText(v: PpeItemOption['variants'][number]): string {
  return v.erp_item_code ? `${v.label} (${v.erp_item_code})` : v.label;
}

/** The item's codes in brackets for next to its name (all = every code); '' when it has none. */
export function itemCodes(item: PpeItemOption, all = false): string {
  const codes = [...new Set(item.variants.flatMap((v) => v.erp_item_code || []))];
  if (codes.length === 0) return '';
  return all || codes.length <= MAX_CODES
    ? `(${codes.join(', ')})`
    : `(${codes[0]} +${codes.length - 1} more)`;
}

/** What the worker has of one item, as a coloured label. */
export function heldLabel(held: PpeWorkerItem | undefined): { text: string; tone: Tone } {
  const until = held?.last?.expires_on ? displayDate(held.last.expires_on) : null;
  switch (held?.status) {
    case 'valid':
      return { text: until ? `Valid until ${until}` : 'Valid, no expiry', tone: 'success' };
    case 'due_soon':
      return { text: `Due soon, ${until}`, tone: 'warning' };
    case 'overdue':
      return { text: `Expired ${until}`, tone: 'danger' };
    default:
      return { text: 'Never given', tone: 'neutral' };
  }
}

/**
 * Steps 2 and 3 of Issue PPE. Step 2 lists every PPE item with what the worker
 * has of it; ticking one opens its colour / size and quantity, and an item can
 * be given in several colours or sizes. Step 3 is the reason and Save: all
 * ticked items become one PPE issue. The list also shows before a worker is
 * chosen; only Save needs one.
 */
@Component({
  selector: 'app-ppe-give-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    FieldError,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    Pill,
    ReactiveFormsModule,
    SelectSearch,
  ],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()">
      <app-card [title]="canGive() ? 'Tick the items to give' : 'What they have'" icon="counter_2">
        @if (options().ppe_items.length === 0) {
          <p class="empty">No PPE items are set up yet.</p>
        } @else {
          <div class="row row--head" aria-hidden="true">
            <span></span>
            <span>Item</span>
            <span>What they have</span>
            <span class="picks">Colour / size (code) and quantity</span>
          </div>
          <ul class="items">
            @for (p of options().ppe_items; track p.id) {
              @let picked = linesOf(p.id);
              <li class="row" [class.row--on]="picked.length > 0">
                <mat-checkbox
                  [checked]="picked.length > 0"
                  [disabled]="!canGive() || (picked.length === 0 && full())"
                  (change)="tick(p, $event.checked)"
                  [aria-label]="p.name"
                />
                <button
                  type="button"
                  class="name"
                  tabindex="-1"
                  [disabled]="!canGive() || (picked.length === 0 && full())"
                  (click)="tick(p, picked.length === 0)"
                >
                  {{ p.name }}
                  @if (itemCodes(p); as codes) {
                    <span class="codes" [title]="itemCodes(p, true)">{{ codes }}</span>
                  }
                </button>
                <div class="held">
                  @if (employee()) {
                    @let held = heldOf(p.id);
                    <app-pill [tone]="held.tone">{{ held.text }}</app-pill>
                    @if (held.detail) {
                      <span class="muted detail">{{ held.detail }}</span>
                    }
                  }
                </div>
                <div class="picks">
                  @for (line of picked; track line) {
                    <div class="pick" [formGroup]="line">
                      @if (p.variants.length > 0) {
                        <mat-form-field subscriptSizing="dynamic">
                          <mat-label>Colour / size</mat-label>
                          <mat-select formControlName="variant">
                            @for (v of p.variants; track v.id) {
                              <mat-option [value]="v.id">{{ variantText(v) }}</mat-option>
                            }
                          </mat-select>
                          <mat-error
                            appFieldError
                            [messages]="{ required: 'Choose a colour / size.' }"
                          />
                        </mat-form-field>
                      } @else {
                        <mat-form-field subscriptSizing="dynamic">
                          <mat-label>Size (if any)</mat-label>
                          <input matInput formControlName="size" maxlength="20" />
                          <mat-error appFieldError />
                        </mat-form-field>
                      }
                      <div class="qty" role="group" [attr.aria-label]="'Quantity of ' + p.name">
                        <button
                          mat-icon-button
                          type="button"
                          aria-label="One less"
                          [disabled]="line.controls.qty.value <= 1"
                          (click)="addQty(line, -1)"
                        >
                          <mat-icon>remove</mat-icon>
                        </button>
                        <input
                          type="number"
                          min="1"
                          [max]="maxQty"
                          formControlName="qty"
                          aria-label="Quantity"
                        />
                        <button
                          mat-icon-button
                          type="button"
                          aria-label="One more"
                          [disabled]="line.controls.qty.value >= maxQty"
                          (click)="addQty(line, 1)"
                        >
                          <mat-icon>add</mat-icon>
                        </button>
                      </div>
                      @if (picked.length > 1) {
                        <button
                          mat-icon-button
                          type="button"
                          aria-label="Remove this colour / size"
                          (click)="remove(line)"
                        >
                          <mat-icon>close</mat-icon>
                        </button>
                      }
                      <mat-error class="wide" appFieldError [control]="line.controls.item" />
                      <mat-error
                        class="wide"
                        appFieldError="Type a quantity from 1 to 50."
                        [control]="line.controls.qty"
                      />
                    </div>
                  }
                  @if (picked.length > 0 && p.variants.length !== 1 && !full()) {
                    <button mat-button type="button" (click)="add(p)">
                      <mat-icon>add</mat-icon>
                      {{ p.variants.length > 0 ? 'Another colour / size' : 'Another size' }}
                    </button>
                  }
                </div>
              </li>
            }
          </ul>
        }
      </app-card>

      @if (canGive()) {
        <app-card class="last" title="Reason and save" icon="counter_3">
          <div class="details">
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
              <mat-label>Issued on</mat-label>
              <input matInput type="date" formControlName="issued_on" [max]="today" />
              <mat-error appFieldError="Enter the issue date." />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Remarks (optional)</mat-label>
              <input matInput formControlName="remarks" maxlength="255" />
              <mat-error appFieldError />
            </mat-form-field>
          </div>

          @if (error(); as message) {
            <div class="error-banner" role="alert">
              <mat-icon aria-hidden="true">error</mat-icon>
              {{ message }}
            </div>
          }
          <div class="save">
            @if (stillValid()) {
              <mat-checkbox formControlName="give_anyway">
                Give anyway (still valid: {{ stillValid() }})
              </mat-checkbox>
            }
            <button mat-flat-button type="submit" [disabled]="saving()">
              <mat-icon>check</mat-icon>
              {{ saveLabel() }}
            </button>
          </div>
        </app-card>
      } @else {
        <p class="empty">You can see this worker's PPE, but not give PPE on their project.</p>
      }
    </form>
  `,
  styles: `
    .items {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .row {
      display: grid;
      grid-template-columns: 40px minmax(130px, 1fr) minmax(170px, 1.1fr) minmax(0, 2.4fr);
      gap: 4px 12px;
      align-items: center;
      min-height: 56px;
      padding: 6px 12px 6px 4px;
      border-bottom: 1px solid var(--app-rule);
    }
    .row--head {
      min-height: 0;
      padding-block: 8px;
      font: 600 11px/16px var(--app-font);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--app-label);
    }
    .row--on {
      background: color-mix(in srgb, var(--app-card-head-bg) 50%, transparent);
    }
    .name {
      padding: 8px 0;
      border: 0;
      background: none;
      color: inherit;
      font: 600 14px/20px var(--app-font);
      text-align: start;
      cursor: pointer;
    }
    .codes {
      font-weight: 400;
      color: var(--app-label);
    }
    .detail {
      display: block;
      margin-top: 2px;
      font-size: 12px;
    }
    .pick {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto 40px;
      gap: 4px 12px;
      align-items: center;
      padding: 6px 0;
    }
    .wide {
      grid-column: 1 / -1;
      font-size: 12px;
    }
    .wide:empty {
      display: none;
    }
    .qty {
      display: inline-flex;
      align-items: center;
      border: 1px solid var(--app-card-border);
      border-radius: 8px;
      background: var(--app-card-bg);
    }
    .qty input {
      width: 40px;
      border: 0;
      background: none;
      color: inherit;
      font: 600 15px/24px var(--app-font);
      text-align: center;
      appearance: textfield;
    }
    .qty input::-webkit-inner-spin-button {
      appearance: none;
    }
    .last {
      margin-top: 16px;
    }
    .details {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 4px 12px;
    }
    .save {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .save button {
      margin-left: auto;
    }
    /* Narrow screens: what they have and the choices go under the item's name. */
    @media (max-width: 900px) {
      .row--head {
        display: none;
      }
      .row {
        grid-template-columns: 40px minmax(0, 1fr);
      }
      .held,
      .picks {
        grid-column: 2;
      }
    }
    @media (max-width: 600px) {
      .pick {
        grid-template-columns: auto 1fr;
      }
      .pick mat-form-field {
        grid-column: 1 / -1;
      }
      .save button {
        width: 100%;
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
  /** What the worker already holds: shown next to each item. */
  readonly status = input<readonly PpeWorkerItem[]>([]);
  /** false = the user may only look at this worker's PPE. */
  readonly canGive = input(true);
  readonly saved = output();

  protected readonly today = businessToday();
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Names of the items the API said are still valid: offer "Give anyway". */
  protected readonly stillValid = signal('');
  protected readonly maxQty = MAX_QTY;
  protected readonly variantText = variantText;
  protected readonly itemCodes = itemCodes;
  protected readonly options = toSignal(
    this.gateway.options().pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );

  protected readonly form = this.fb.group({
    /** One line per ticked item, or more when it is given in several colours / sizes. */
    items: this.fb.array([] as Line[]),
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

  private readonly lineValues = toSignal(this.lines.valueChanges, {
    initialValue: this.lines.value,
  });
  protected readonly full = computed(() => this.lineValues().length >= MAX_LINES);
  protected readonly saveLabel = computed(() => {
    if (this.saving()) return 'Saving…';
    const n = new Set(this.lineValues().map((l) => l.item)).size;
    return n === 0 ? 'Save' : `Save ${n} ${n === 1 ? 'item' : 'items'}`;
  });

  private readonly formDirective = viewChild.required(FormGroupDirective);
  private lastEmployeeId: string | null = null;

  constructor() {
    effect(() => {
      const id = this.employeeId();
      if (id === this.lastEmployeeId) return;
      if (this.lastEmployeeId !== null) this.startAgain();
      this.lastEmployeeId = id;
      this.error.set(null);
    });
  }

  /** The item's ticked lines; reading lineValues keeps the page in step with the form. */
  protected linesOf(itemId: string): readonly Line[] {
    this.lineValues();
    return this.lines.controls.filter((l) => l.controls.item.value === itemId);
  }

  protected heldOf(itemId: string): { text: string; tone: Tone; detail: string } {
    const held = this.status().find((s) => s.item.id === itemId);
    const last = held?.last;
    const size = last?.variant ?? last?.size;
    return {
      ...heldLabel(held),
      detail: last ? `Given ${displayDate(last.issued_on)}${size ? ' · ' + size : ''}` : '',
    };
  }

  protected tick(item: PpeItemOption, on: boolean): void {
    if (on) this.add(item);
    else for (const line of this.linesOf(item.id)) this.remove(line);
  }

  protected add(item: PpeItemOption): void {
    this.error.set(null);
    this.lines.push(this.newLine(item));
  }

  protected remove(line: Line): void {
    this.lines.removeAt(this.lines.controls.indexOf(line));
  }

  protected addQty(line: Line, step: number): void {
    const qty = line.controls.qty;
    qty.setValue(Math.min(MAX_QTY, Math.max(1, (Number(qty.value) || 1) + step)));
  }

  private newLine(item: PpeItemOption): Line {
    const only = item.variants.length === 1 ? item.variants[0].id : ''; // nothing to choose
    return this.fb.group({
      item: item.id,
      variant: [only, item.variants.length > 0 ? Validators.required : []],
      size: '',
      qty: [1, [Validators.required, Validators.min(1), Validators.max(MAX_QTY)]],
    });
  }

  /** Nothing ticked, today's date and no messages. */
  private startAgain(): void {
    this.lines.clear();
    this.formDirective().resetForm(); // also forgets that Save was pressed
    this.error.set(null);
    this.stillValid.set('');
    this.saving.set(false);
  }

  protected submit(): void {
    this.clearServerErrors();
    this.form.markAllAsTouched();
    const employee = this.employee();
    this.error.set(
      !employee
        ? 'Choose the worker first, in step 1.'
        : this.lines.length === 0
          ? 'Tick at least one item in step 2.'
          : this.lines.invalid
            ? `Check the colour / size and quantity of: ${this.names((l) => l.invalid)}.`
            : null,
    );
    if (!employee || this.error() || this.form.invalid || this.saving()) return;

    const v = this.form.getRawValue();
    const deducts = this.reason()?.deducts ?? false;
    this.saving.set(true);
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
          const item = this.options().ppe_items.find((i) => i.id === l.item);
          const variant = item?.variants.find((x) => x.id === l.variant) ?? null;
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
          this.stillValid.set(
            this.names((_, i) => !!fields[`items.${i}.item`]?.startsWith('Still valid')),
          );
          this.error.set(
            unmatched[0] ?? (Object.keys(fields).length ? null : apiErrorMessage(err)),
          );
          this.saving.set(false);
        },
      });
  }

  /** Names of the ticked items that match, for messages next to Save (the list can be off screen). */
  private names(match: (line: Line, index: number) => boolean): string {
    const ids = new Set(this.lines.controls.filter(match).map((l) => l.controls.item.value));
    return this.options()
      .ppe_items.filter((i) => ids.has(i.id))
      .map((i) => i.name)
      .join(', ');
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
