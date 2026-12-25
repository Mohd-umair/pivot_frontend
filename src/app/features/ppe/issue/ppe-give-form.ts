import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { STEPPER_GLOBAL_OPTIONS, StepperSelectionEvent } from '@angular/cdk/stepper';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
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
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { MatStepper, MatStepperModule } from '@angular/material/stepper';
import { catchError, of } from 'rxjs';

import { FieldError } from '../../../shared/forms/field-error';
import { DateInput } from '../../../shared/forms/date-input';
import { applyServerErrors } from '../../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../../shared/http/api-error';
import { Pill, Tone } from '../../../shared/ui/pill';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { Toast } from '../../../shared/ui/toast';
import { businessToday, displayDate } from '../../../shared/util/dates';
import { Employee } from '../../employees/employees.models';
import { HseGateway } from '../../hse/hse.gateway';
import { EMPTY_HSE_OPTIONS, PpeItemOption } from '../../hse/hse.models';
import { textOrNull } from '../../hse/profile/hse-base';
import { PpeGateway } from '../ppe.gateway';
import { PpeBulkIssueResult, PpeHeldCount, PpeStillValid, PpeWorkerItem } from '../ppe.models';
import {
  MAX_QTY,
  PpeWorkerSizes,
  WorkerSize,
  emptyFirst,
  hasNoSize,
  startSize,
  variantText,
} from './ppe-worker-sizes';

const MAX_LINES = 30;
/** An item with more codes than this shows the first one and how many more there are. */
const MAX_CODES = 3;

/** One item to give: its colour / size and quantity, for everyone or (workers) per worker. */
type Line = FormGroup<{
  item: FormControl<string>;
  variant: FormControl<string>;
  size: FormControl<string>;
  qty: FormControl<number>;
  workers: FormControl<readonly WorkerSize[] | null>;
}>;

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

/** "Ali (13724), Samuel (02391) and 4 more" */
export function workerNames(rows: readonly WorkerSize[], max = 3): string {
  const names = rows.slice(0, max).map((r) => `${r.full_name} (${r.employee_no})`);
  return names.join(', ') + (rows.length > max ? ` and ${rows.length - max} more` : '');
}

/** "Labour, 42 × 12, Labour, 43 × 3": pieces per colour / size, for a last look before Save. */
export function sizeTotals(item: PpeItemOption, rows: readonly WorkerSize[]): string {
  const totals = new Map<string, number>();
  for (const r of rows) {
    const text = item.variants.find((v) => v.id === r.variant)?.label ?? (r.size || 'No size');
    totals.set(text, (totals.get(text) ?? 0) + r.qty);
  }
  return [...totals].map(([text, n]) => `${text} × ${n}`).join('; ');
}

/** How many of these workers still hold every ticked item, so skipping leaves them with nothing. */
export function gettingNothing(held: readonly PpeStillValid[], items: number): number {
  return held.filter((w) => w.items.length >= items).length;
}

/** "Save for 10 employees": those who really get something. */
export function saveText(workers: number, skipped: number): string {
  if (workers === 0) return 'Save';
  const n = workers - skipped;
  return `Save for ${n} ${n === 1 ? 'employee' : 'employees'}`;
}

/** Same cap as the API (PpeBulkIssueRequest). */
export const MAX_WORKERS = 500;

/** Every word typed is in the item's name, or in the code, colour or size of one of its variants. */
export function matchesItem(item: PpeItemOption, text: string): boolean {
  const all = [item.name, ...item.variants.map(variantText)].join(' ').toLowerCase();
  return text
    .toLowerCase()
    .split(/\s+/)
    .every((word) => all.includes(word));
}

/** What several workers have of one item, one coloured label per state that occurs. */
export function heldCountLabels(
  held: PpeHeldCount | undefined,
  workers: number,
): { text: string; tone: Tone }[] {
  const { valid = 0, due_soon = 0, overdue = 0 } = held ?? {};
  const never = Math.max(0, workers - valid - due_soon - overdue);
  const labels: [number, string, Tone][] = [
    [valid, 'valid', 'success'],
    [due_soon, 'due soon', 'warning'],
    [overdue, 'expired', 'danger'],
    [never, 'never given', 'neutral'],
  ];
  return labels.filter(([n]) => n > 0).map(([n, text, tone]) => ({ text: `${n} ${text}`, tone }));
}

/** The workers in a 422 answer that asks what to do with items that are still valid. */
function stillValidWorkers(err: unknown): readonly PpeStillValid[] {
  const body = err instanceof HttpErrorResponse && err.status === 422 ? err.error : null;
  return (body as { still_valid?: readonly PpeStillValid[] } | null)?.still_valid ?? [];
}

/** The wizard's steps, in order. */
export const STEP = { worker: 0, items: 1, save: 2 } as const;

/**
 * The Issue PPE wizard, one step on screen at a time. Step 1 (ticking the
 * workers) is the page's own content. Step 2 lists every PPE item with what the
 * workers have of it; ticking one opens its colour / size and quantity, and an
 * item can be given in several colours or sizes. Step 3 is the reason and Save:
 * every worker gets all ticked items, as one PPE issue each. For several workers
 * an item has one size for everyone, or a list with a size per worker. The steps on top
 * can be opened in any order; Next and Save say what is missing.
 */
@Component({
  selector: 'app-ppe-give-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    FieldError,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
    MatStepperModule,
    NgTemplateOutlet,
    Pill,
    PpeWorkerSizes,
    ReactiveFormsModule,
    SelectSearch,
  ],
  // Lets finished steps show a tick (the default shows a pencil).
  providers: [
    { provide: STEPPER_GLOBAL_OPTIONS, useValue: { displayDefaultIndicatorType: false } },
  ],
  template: `
    <ng-template #forWorker>
      <p class="for">
        <mat-icon aria-hidden="true">person</mat-icon>
        @if (employee(); as e) {
          <span
            >For <strong>{{ e.full_name }}</strong> ({{ e.employee_no }})</span
          >
        } @else if (workers().length > 0) {
          <span
            >For <strong>{{ workers().length }} workers</strong>. Each one gets everything you
            tick.</span
          >
        } @else {
          <span class="muted">No worker chosen yet</span>
        }
      </p>
    </ng-template>
    <ng-template #problem>
      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>
          {{ message }}
        </div>
      }
    </ng-template>

    <div [formGroup]="form" class="panel wizard">
      <mat-stepper
        orientation="horizontal"
        labelPosition="bottom"
        animationDuration="200ms"
        [selectedIndex]="step()"
        (selectedIndexChange)="step.set($event)"
        (selectionChange)="stepChanged($event)"
      >
        <!-- The open step shows its number, not a pencil; finished ones show a tick. -->
        <ng-template matStepperIcon="edit" let-index="index">{{ index + 1 }}</ng-template>
        <mat-step label="Workers" [completed]="workers().length > 0">
          <ng-content />
          <div class="step-actions">
            <ng-container [ngTemplateOutlet]="problem" />
            <button mat-flat-button type="button" (click)="next()">Next</button>
          </div>
        </mat-step>

        <mat-step label="Items" [completed]="lineValues().length > 0 && lines.valid">
          <ng-container [ngTemplateOutlet]="forWorker" />
          @if (options().ppe_items.length === 0) {
            <p class="empty">No PPE items are set up yet.</p>
          } @else {
            <div class="find" role="search" aria-label="Filter items">
              <mat-form-field subscriptSizing="dynamic">
                <mat-icon matPrefix aria-hidden="true">search</mat-icon>
                <mat-label>Search item, code, colour or size</mat-label>
                <input
                  matInput
                  autocomplete="off"
                  maxlength="100"
                  [value]="itemText()"
                  (input)="itemText.set($any($event.target).value)"
                />
              </mat-form-field>
              <mat-form-field subscriptSizing="dynamic">
                <mat-label>Which items to show</mat-label>
                <mat-select [value]="show()" (selectionChange)="show.set($event.value)">
                  <mat-option value="all">All items</mat-option>
                  <mat-option value="ticked">Only items I ticked</mat-option>
                  <mat-option value="needed" [disabled]="workers().length === 0"
                    >Only items they need (expired, due soon or never given)</mat-option
                  >
                </mat-select>
              </mat-form-field>
              @if (itemText() || show() !== 'all') {
                <button mat-button type="button" (click)="showAll()">
                  <mat-icon>filter_alt_off</mat-icon>
                  Clear filters
                </button>
              }
            </div>
            <div class="row row--head" aria-hidden="true">
              <span></span>
              <span>Item</span>
              <span>What they have</span>
              <span class="picks">Colour / size (code) and quantity</span>
            </div>
            <ul class="items">
              @for (p of items(); track p.id) {
                @let picked = linesOf(p.id);
                <li class="row" [class.row--on]="picked.length > 0">
                  <mat-checkbox
                    [checked]="picked.length > 0"
                    [disabled]="picked.length === 0 && full()"
                    (change)="tick(p, $event.checked)"
                    [aria-label]="p.name"
                  />
                  <button
                    type="button"
                    class="name"
                    tabindex="-1"
                    [disabled]="picked.length === 0 && full()"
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
                    } @else if (workers().length > 1) {
                      @for (h of heldByMany(p.id); track h.tone) {
                        <app-pill [tone]="h.tone">{{ h.text }}</app-pill>
                      }
                    }
                  </div>
                  <div class="picks">
                    @for (line of picked; track line) {
                      @let own = line.controls.workers.value;
                      <div class="pick" [formGroup]="line">
                        @if (p.variants.length > 0) {
                          <mat-form-field subscriptSizing="dynamic">
                            <mat-label>{{
                              workers().length > 1 && picked.length === 1
                                ? 'Size for everyone'
                                : 'Colour / size'
                            }}</mat-label>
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
                            <mat-label>{{
                              workers().length > 1 ? 'Size for everyone (if any)' : 'Size (if any)'
                            }}</mat-label>
                            <input matInput formControlName="size" maxlength="20" />
                            <mat-error appFieldError />
                          </mat-form-field>
                        }
                        @if (!own) {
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
                        }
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
                      @if (own) {
                        <div class="own">
                          @if (empty(own); as n) {
                            <span>{{ n }} of {{ own.length }} workers have no size yet.</span>
                            @if (line.controls.variant.value || line.controls.size.value) {
                              <button mat-stroked-button type="button" (click)="fillEmpty(line)">
                                Fill empty sizes with {{ sizeOf(line, p) }}
                              </button>
                            }
                          } @else {
                            <span class="muted">Every worker has a size.</span>
                          }
                          <button mat-button type="button" (click)="sameForAll(line)">
                            Same size for everyone
                          </button>
                        </div>
                        @if (line.controls.workers.touched) {
                          <mat-error
                            class="wide"
                            appFieldError
                            [messages]="{ missing: 'Choose a size for the workers marked in red.' }"
                            [control]="line.controls.workers"
                          />
                        }
                      } @else if (
                        workers().length > 1 && picked.length === 1 && p.variants.length !== 1
                      ) {
                        <button
                          mat-button
                          type="button"
                          [disabled]="loadingSizes()"
                          (click)="sizePerWorker(line)"
                        >
                          <mat-icon>straighten</mat-icon>
                          Set size per worker
                        </button>
                      }
                    }
                    @if (
                      picked.length > 0 &&
                      p.variants.length !== 1 &&
                      !full() &&
                      !picked[0].controls.workers.value
                    ) {
                      <button mat-button type="button" (click)="add(p)">
                        <mat-icon>add</mat-icon>
                        {{ p.variants.length > 0 ? 'Another colour / size' : 'Another size' }}
                      </button>
                    }
                  </div>
                  @if (picked[0]?.controls?.workers?.value; as own) {
                    <app-ppe-worker-sizes
                      [item]="p"
                      [rows]="own"
                      (rowsChange)="picked[0].controls.workers.setValue($event)"
                      [showMissing]="picked[0].controls.workers.touched"
                    />
                  }
                </li>
              }
            </ul>
            @if (items().length === 0) {
              <p class="empty">No items match these filters.</p>
            }
          }
          <div class="step-actions">
            <ng-container [ngTemplateOutlet]="problem" />
            <button mat-button type="button" (click)="goTo(STEP.worker)">Back</button>
            <button mat-flat-button type="button" (click)="next()">Next</button>
          </div>
        </mat-step>

        <mat-step label="Reason and save" [completed]="false">
          <ng-container [ngTemplateOutlet]="forWorker" />
          @if (summary().length > 0) {
            <ul class="summary" aria-label="Items to give">
              @for (row of summary(); track $index) {
                <li>
                  <strong>{{ row.name }}</strong> {{ row.detail }}
                </li>
              }
            </ul>
          }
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
                    ? workers().length > 1
                      ? 'Each worker pays this. Type the amount.'
                      : 'The worker pays for this. Type the amount.'
                    : 'Empty = the usual ' + reason()?.deduction_amount + ' AED.'
                }}</mat-hint>
                <mat-error appFieldError />
              </mat-form-field>
            }
            <mat-form-field>
              <mat-label>Issued on</mat-label>
              <input matInput type="date" formControlName="issued_on" [max]="today" />
              <mat-error appFieldError [messages]="{ required: 'Enter the issue date.' }" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Remarks (optional)</mat-label>
              <input matInput formControlName="remarks" maxlength="255" />
              <mat-error appFieldError />
            </mat-form-field>
          </div>

          @if (stillValid().length > 0) {
            <div class="still" role="group" aria-labelledby="still-valid-title">
              <p id="still-valid-title">
                <strong>
                  {{ stillValid().length }}
                  {{ stillValid().length === 1 ? 'worker still has' : 'workers still have' }} a
                  valid item. What should happen?
                </strong>
              </p>
              <ul>
                @for (w of stillValid().slice(0, maxNames); track w.employee_no) {
                  <li>{{ w.full_name }} ({{ w.employee_no }}): {{ stillValidText(w) }}</li>
                }
                @if (stillValid().length > maxNames) {
                  <li>and {{ stillValid().length - maxNames }} more</li>
                }
              </ul>
              <mat-radio-group formControlName="still_valid" aria-labelledby="still-valid-title">
                <mat-radio-button value="skip">Skip these items for them</mat-radio-button>
                <mat-radio-button value="give">Give anyway</mat-radio-button>
              </mat-radio-group>
            </div>
          }
          <div class="step-actions">
            <ng-container [ngTemplateOutlet]="problem" />
            <button mat-button type="button" (click)="goTo(STEP.items)">Back</button>
            <button mat-flat-button type="button" [disabled]="saving()" (click)="submit()">
              <mat-icon>check</mat-icon>
              {{ saveLabel() }}
            </button>
          </div>
        </mat-step>
      </mat-stepper>
    </div>
  `,
  styles: `
    .find {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px 12px;
      margin: 12px 0 8px;
    }
    .for mat-icon {
      flex: none;
    }
    .find mat-form-field {
      --mat-form-field-container-height: 40px;
      --mat-form-field-container-vertical-padding: 8px;
    }
    .find button {
      justify-self: start;
    }
    .held {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .held .detail {
      flex-basis: 100%;
    }
    .still {
      margin-bottom: 8px;
      padding: 12px 16px;
      border: 1px solid var(--app-card-border);
      border-radius: 8px;
    }
    .still p {
      margin: 0;
    }
    .still ul {
      margin: 8px 0;
      padding-left: 20px;
      line-height: 24px;
    }
    .still mat-radio-button {
      margin-right: 16px;
    }
    :host {
      display: block;
      scroll-margin-top: 80px; /* below the top bar */
    }
    /* The worker's PPE history can follow, so a short step stays short. */
    .wizard {
      min-height: 0;
    }
    .for {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 12px;
    }
    .summary {
      margin: 0 0 20px;
      padding: 12px 16px 12px 32px;
      border: 1px solid var(--app-card-border);
      border-radius: 8px;
      line-height: 24px;
    }
    .step-actions {
      flex-wrap: wrap;
      align-items: center;
      margin-top: 16px;
    }
    /* In the pinned bar, so a message shows wherever the list is scrolled to. */
    .step-actions .error-banner {
      flex: 1 1 240px;
      margin: 0;
    }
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
    .own {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 12px;
    }
    app-ppe-worker-sizes {
      grid-column: 1 / -1;
      margin: 4px 0 8px 8px;
    }
    .details {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 4px 12px;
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
      .find {
        grid-template-columns: minmax(0, 1fr);
      }
      .pick {
        grid-template-columns: auto 1fr;
      }
      .pick mat-form-field {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class PpeGiveForm {
  private readonly gateway = inject(HseGateway);
  private readonly ppe = inject(PpeGateway);
  private readonly toast = inject(Toast);
  private readonly fb = inject(FormBuilder).nonNullable;

  /** Ids of the ticked workers. */
  readonly workers = input<readonly string[]>([]);
  /** The worker, once loaded, when exactly one is ticked. */
  readonly employee = input<Employee | null>(null);
  /** What the worker already holds: shown next to each item. */
  readonly status = input<readonly PpeWorkerItem[]>([]);
  /** For several workers: how many of them hold each item. */
  readonly counts = input<readonly PpeHeldCount[]>([]);
  readonly saved = output<PpeBulkIssueResult>();
  /** The open step (see STEP). */
  readonly step = model<number>(STEP.worker);

  protected readonly today = businessToday();
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Workers the API said still hold a valid item: the user chooses to skip or give. */
  protected readonly stillValid = signal<readonly PpeStillValid[]>([]);
  protected readonly maxNames = 8;
  protected readonly loadingSizes = signal(false);
  protected readonly itemText = signal('');
  protected readonly show = signal<'all' | 'ticked' | 'needed'>('all');
  protected readonly STEP = STEP;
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
    still_valid: [null as 'skip' | 'give' | null],
  });
  protected readonly lines = this.form.controls.items;

  private readonly reasonId = toSignal(this.form.controls.reason.valueChanges, {
    initialValue: '',
  });
  protected readonly reason = computed(
    () => this.options().ppe_reasons.find((r) => r.id === this.reasonId()) ?? null,
  );

  private readonly choice = toSignal(this.form.controls.still_valid.valueChanges, {
    initialValue: null,
  });
  protected readonly lineValues = toSignal(this.lines.valueChanges, {
    initialValue: this.lines.value,
  });
  /** The items that match the search box and Show. */
  protected readonly items = computed(() => {
    const show = this.show();
    const ticked = new Set(this.lineValues().map((l) => l.item));
    return this.options().ppe_items.filter(
      (i) =>
        matchesItem(i, this.itemText()) &&
        (show === 'all' || (show === 'ticked' ? ticked.has(i.id) : this.needed(i.id))),
    );
  });
  protected readonly full = computed(() => this.lineValues().length >= MAX_LINES);
  protected readonly saveLabel = computed(() => {
    if (this.saving()) return 'Saving…';
    const items = new Set(this.lineValues().map((l) => l.item)).size;
    const skipped = this.choice() === 'skip' ? gettingNothing(this.stillValid(), items) : 0;
    return saveText(this.workers().length, skipped);
  });

  /** What will be given, for a last look before Save. */
  protected readonly summary = computed(() =>
    this.lineValues().map((l) => {
      const item = this.options().ppe_items.find((i) => i.id === l.item);
      const variant = item?.variants.find((v) => v.id === l.variant);
      return {
        name: item?.name ?? '',
        detail:
          item && l.workers
            ? `size per worker: ${sizeTotals(item, l.workers)}`
            : `${variant ? variantText(variant) : (l.size ?? '')} × ${l.qty ?? 1}`,
      };
    }),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly stepper = viewChild.required(MatStepper);
  private readonly formDirective = viewChild.required(FormGroupDirective);

  constructor() {
    // A changed item takes the message about the old one away.
    effect(() => {
      this.lineValues();
      untracked(() => this.error.set(null));
    });

    // Other workers: the answer about still valid items was for the last ones.
    effect(() => {
      this.workers();
      untracked(() => {
        this.askAgain();
        this.error.set(null);
      });
    });

    // Back at the items with other workers: the size lists follow the ticked workers.
    const choosing = computed(() => this.step() === STEP.worker);
    effect(() => {
      this.workers();
      if (!choosing()) untracked(() => this.syncSizes());
    });
  }

  protected goTo(step: number): void {
    this.stepper().selectedIndex = step;
  }

  /** Opens the next step, or says what this one still needs. */
  protected next(): void {
    const step = this.step();
    if (step === STEP.items) this.lines.markAllAsTouched();
    const problem = step === STEP.worker ? this.workerProblem() : this.itemsProblem();
    if (problem && step === STEP.items) this.showMissingSizes();
    this.error.set(problem);
    if (problem && step === STEP.items) this.showAll(); // the item may be filtered out
    if (!problem) this.goTo(step + 1);
  }

  protected stepChanged(event: StepperSelectionEvent): void {
    this.error.set(null);
    // Leaving a step does not turn its empty fields red; Next and Save do.
    event.previouslySelectedStep.interacted = false;
    // A long list was scrolled down: the new step starts at its top.
    const host = this.host.nativeElement;
    if (host.getBoundingClientRect().top < 80) host.scrollIntoView({ block: 'start' });
  }

  private workerProblem(): string | null {
    const n = this.workers().length;
    if (n === 0) return 'Tick at least one worker.';
    return n > MAX_WORKERS ? `Tick at most ${MAX_WORKERS} workers at a time.` : null;
  }

  private itemsProblem(): string | null {
    if (this.lines.length === 0) return 'Tick at least one item.';
    const other = this.outOfStep();
    if (other.length > 0) {
      this.syncSizes();
      return `Loading the workers of: ${this.names((l) => other.includes(l))}. Try again in a moment.`;
    }
    const noSize = this.lines.controls.find((l) => l.controls.workers.hasError('missing'));
    if (noSize) {
      const rows = (noSize.controls.workers.value ?? []).filter(hasNoSize);
      return `Choose a size of ${this.names((l) => l === noSize)} for: ${workerNames(rows)}.`;
    }
    return this.lines.invalid
      ? `Check the colour / size and quantity of: ${this.names((l) => l.invalid)}.`
      : null;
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

  /** Several workers: how many have the item valid, due soon, expired, or never had it. */
  protected heldByMany(itemId: string): { text: string; tone: Tone }[] {
    return heldCountLabels(
      this.counts().find((c) => c.item === itemId),
      this.workers().length,
    );
  }

  /** At least one chosen worker does not have the item, or not for long. */
  private needed(itemId: string): boolean {
    if (this.workers().length > 1) {
      return (this.counts().find((c) => c.item === itemId)?.valid ?? 0) < this.workers().length;
    }
    return this.status().find((s) => s.item.id === itemId)?.status !== 'valid';
  }

  protected showAll(): void {
    this.itemText.set('');
    this.show.set('all');
  }

  protected stillValidText(w: PpeStillValid): string {
    return w.items.map((i) => `${i.name}, valid until ${displayDate(i.valid_until)}`).join('; ');
  }

  private askAgain(): void {
    this.stillValid.set([]);
    this.form.controls.still_valid.setValue(null);
  }

  protected tick(item: PpeItemOption, on: boolean): void {
    if (on) this.add(item);
    else for (const line of this.linesOf(item.id)) this.remove(line);
  }

  protected add(item: PpeItemOption): void {
    this.error.set(null);
    this.askAgain();
    this.lines.push(this.newLine(item));
  }

  protected remove(line: Line): void {
    this.askAgain();
    this.lines.removeAt(this.lines.controls.indexOf(line));
  }

  protected addQty(line: Line, step: number): void {
    const qty = line.controls.qty;
    qty.setValue(Math.min(MAX_QTY, Math.max(1, (Number(qty.value) || 1) + step)));
  }

  protected empty(rows: readonly WorkerSize[]): number {
    return rows.filter(hasNoSize).length;
  }

  /** The size for everyone, in words. */
  protected sizeOf(line: Line, item: PpeItemOption): string {
    const { variant, size } = line.controls;
    return item.variants.find((v) => v.id === variant.value)?.label ?? size.value;
  }

  /** Opens the list with a size per worker: the one they got last, or empty. */
  protected sizePerWorker(line: Line): void {
    const item = this.itemOf(line);
    const ids = this.workers();
    if (!item || this.loadingSizes()) return;
    this.loadingSizes.set(true);
    this.ppe.lastSizes(ids, item.id).subscribe({
      next: (workers) => {
        this.loadingSizes.set(false);
        if (ids !== this.workers()) return this.syncSizes(); // others were ticked meanwhile
        const kept = new Map(line.controls.workers.value?.map((r) => [r.id, r]));
        const rows = workers.map(
          (w) => kept.get(w.id) ?? startSize(item, w, Number(line.controls.qty.value) || 1),
        );
        this.setSizes(line, emptyFirst(rows));
        this.syncSizes(); // the next list, if any
      },
      error: (err: unknown) => {
        this.loadingSizes.set(false);
        this.error.set(apiErrorMessage(err, 'Could not load the workers.'));
      },
    });
  }

  /** Closes the list: the line's own colour / size and quantity count again. */
  protected sameForAll(line: Line): void {
    this.setSizes(line, null);
  }

  /** The size for everyone, for the workers who have none yet. */
  protected fillEmpty(line: Line): void {
    const { variant, size, workers } = line.controls;
    workers.setValue(
      (workers.value ?? []).map((r) =>
        hasNoSize(r) ? { ...r, variant: variant.value, size: size.value.trim() } : r,
      ),
    );
  }

  private setSizes(line: Line, rows: readonly WorkerSize[] | null): void {
    const { variant, workers } = line.controls;
    const choose = (this.itemOf(line)?.variants.length ?? 0) > 0;
    // With a list, the size for everyone is only a help to fill it.
    variant.setValidators(choose && !rows ? Validators.required : null);
    variant.updateValueAndValidity({ emitEvent: false });
    workers.setValidators(
      choose ? (c) => ((c.value ?? []).some(hasNoSize) ? { missing: true } : null) : null,
    );
    workers.markAsUntouched();
    workers.setValue(rows);
  }

  /** Lines whose size list is not for exactly the ticked workers. */
  private outOfStep(): Line[] {
    const ids = new Set(this.workers());
    return this.lines.controls.filter((l) => {
      const rows = l.controls.workers.value;
      return rows !== null && (rows.length !== ids.size || rows.some((r) => !ids.has(r.id)));
    });
  }

  /** Other workers were ticked: sizes already chosen stay, new workers are added. */
  private syncSizes(): void {
    const line = this.outOfStep()[0];
    const ids = this.workers();
    if (!line || ids.length === 0) return;
    if (ids.length > 1) return this.sizePerWorker(line);
    // One worker left: an ordinary line again, with that worker's size.
    const row = line.controls.workers.value?.find((r) => r.id === ids[0]);
    if (row) line.patchValue({ variant: row.variant, size: row.size, qty: row.qty });
    this.sameForAll(line);
    this.syncSizes();
  }

  /** The workers without a size come first in their list. */
  private showMissingSizes(): void {
    for (const { controls } of this.lines.controls) {
      if (controls.workers.hasError('missing')) {
        // No event: that would clear the message about them.
        controls.workers.setValue(emptyFirst(controls.workers.value ?? []), { emitEvent: false });
      }
    }
  }

  private itemOf(line: Line): PpeItemOption | undefined {
    return this.options().ppe_items.find((i) => i.id === line.controls.item.value);
  }

  private newLine(item: PpeItemOption): Line {
    const only = item.variants.length === 1 ? item.variants[0].id : ''; // nothing to choose
    return this.fb.group({
      item: item.id,
      variant: [only, item.variants.length > 0 ? Validators.required : []],
      size: '',
      qty: [1, [Validators.required, Validators.min(1), Validators.max(MAX_QTY)]],
      workers: [null as readonly WorkerSize[] | null],
    });
  }

  /** Nothing ticked, today's date and no messages. */
  private startAgain(): void {
    this.lines.clear();
    this.formDirective().resetForm(); // also forgets that Save was pressed
    this.error.set(null);
    this.stillValid.set([]);
    this.showAll();
    this.saving.set(false);
  }

  protected submit(): void {
    this.clearServerErrors();
    this.form.markAllAsTouched();
    const noWorker = this.workerProblem();
    const problem = noWorker ?? this.itemsProblem();
    if (problem) {
      this.goTo(noWorker ? STEP.worker : STEP.items);
      this.showMissingSizes();
    }
    this.error.set(problem);
    if (problem || this.form.invalid || this.saving()) return;
    if (this.stillValid().length > 0 && !this.form.controls.still_valid.value) {
      this.error.set('Choose what should happen with the items that are still valid.');
      return;
    }

    const v = this.form.getRawValue();
    const deducts = this.reason()?.deducts ?? false;
    this.saving.set(true);
    this.ppe
      .giveToWorkers({
        employees: this.workers(),
        issued_on: v.issued_on,
        reason: v.reason,
        deduction_amount:
          deducts && v.deduction_amount !== null ? Number(v.deduction_amount) : null,
        remarks: textOrNull(v.remarks),
        still_valid: v.still_valid,
        items: v.items.map((l) => {
          const item = this.options().ppe_items.find((i) => i.id === l.item);
          const variant = item?.variants.find((x) => x.id === l.variant) ?? null;
          if (l.workers) {
            return {
              item: l.item,
              variant: null,
              qty: 1,
              size: null,
              workers: l.workers.map((r) => ({
                employee: r.id,
                variant: r.variant || null,
                size: textOrNull(r.size),
                qty: r.qty,
              })),
            };
          }
          return {
            item: l.item,
            variant: variant?.id ?? null,
            qty: Number(l.qty),
            size: variant ? variant.size : textOrNull(l.size),
          };
        }),
      })
      .subscribe({
        next: (result) => {
          this.startAgain();
          this.goTo(STEP.worker);
          this.saved.emit(result);
        },
        error: (err: unknown) => {
          this.saving.set(false);
          const held = stillValidWorkers(err);
          if (held.length > 0) {
            this.stillValid.set(held);
            this.toast.error('Not saved yet. Choose what to do with the items still valid.');
            return;
          }
          const { employees, still_valid, ...fields } = apiFieldErrors(err);
          if (employees ?? still_valid) {
            if (employees) this.goTo(STEP.worker);
            this.fail(employees ?? still_valid);
            return;
          }
          const unmatched = applyServerErrors(this.form, fields);
          // Anything else wrong with an item is shown on the item itself.
          const onItems = Object.keys(fields).some((key) => key.startsWith('items.'));
          if (onItems) {
            this.showAll();
            this.goTo(STEP.items);
          }
          const message =
            unmatched[0] ??
            (onItems
              ? 'Check the items marked in red.'
              : Object.keys(fields).length
                ? null
                : apiErrorMessage(err));
          this.fail(message);
        },
      });
  }

  /** Not saved: a toast, and the reason above the buttons unless it is on a field. */
  private fail(reason: string | null): void {
    this.error.set(reason);
    this.toast.error(`Not saved. ${reason ?? 'Check the fields marked in red.'}`);
  }

  /** Names of the ticked items that match, for messages away from the list. */
  private names(match: (line: Line, index: number) => boolean): string {
    const ids = new Set(this.lines.controls.filter(match).map((l) => l.controls.item.value));
    return this.options()
      .ppe_items.filter((i) => ids.has(i.id))
      .map((i) => i.name)
      .join(', ');
  }

  /** Messages from the last save must not block the next one. */
  private clearServerErrors(): void {
    const { items, ...rest } = this.form.controls;
    const controls = [
      ...Object.values(rest),
      ...items.controls.flatMap((l) => Object.values(l.controls)),
    ];
    for (const control of controls) control.updateValueAndValidity({ emitEvent: false });
  }
}
