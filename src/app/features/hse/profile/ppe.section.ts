import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { SelectSearch } from '../../../shared/ui/select-search.directive';
import { MatTooltipModule } from '@angular/material/tooltip';

import { EmployeeDetails } from '../../../shared/employee/employee-details';
import { businessToday, displayDate } from '../../../shared/util/dates';
import { allows } from '../../employees/employees.models';
import { PPE_ISSUE_LABELS, PpeIssue, PpeIssueType, PpeItemOption, PpeLine } from '../hse.models';
import { Card } from '../../../shared/ui/card';
import { Pill } from '../../../shared/ui/pill';
import { HseRecordDialog, HseSection, textOrNull } from './hse-base';
import { FieldError } from '../../../shared/forms/field-error';
import { DateInput } from '../../../shared/forms/date-input';

/** Value of "No kit" (mat-select treats null as nothing chosen). */
const NO_KIT = '-';
const MAX_LINES = 30;

@Component({
  selector: 'app-ppe-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    EmployeeDetails,
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.record ? 'Edit PPE issue' : 'Issue PPE' }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()">
      <mat-dialog-content>
        <div class="dialog-fields">
          <app-employee-details [employee]="data.employee" />
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Issue type</mat-label>
              <mat-select formControlName="issue_type">
                @for (t of issueTypes; track t) {
                  <mat-option [value]="t">{{ issueLabels[t] }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Issued on</mat-label>
              <input matInput type="date" formControlName="issued_on" [max]="today" />
              <mat-error appFieldError [messages]="{ required: 'Enter the issue date.' }" />
            </mat-form-field>
          </div>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Reason</mat-label>
              <mat-select formControlName="reason">
                @for (r of reasons(); track r.id) {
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
                  [placeholder]="reason()?.deduction_amount?.toString() ?? ''"
                />
                <mat-hint>{{
                  reason()?.deduction_amount === null
                    ? 'The worker pays for this. Type the amount.'
                    : 'Empty = the usual ' + reason()?.deduction_amount + ' AED.'
                }}</mat-hint>
                <mat-error appFieldError />
              </mat-form-field>
            }
          </div>

          @if (!data.record && kits().length > 0) {
            <mat-form-field>
              <mat-label>Standard kit</mat-label>
              <mat-select [value]="kitId()" (selectionChange)="useKit($event.value)">
                <mat-option [value]="noKit">No kit</mat-option>
                @for (k of kits(); track k.id) {
                  <mat-option [value]="k.id">{{ k.name }}</mat-option>
                }
              </mat-select>
              <mat-hint>Fills in the items below. You can still change them.</mat-hint>
            </mat-form-field>
          }
          <p class="lines-title">Items</p>
          <div formArrayName="items" class="lines">
            @for (line of form.controls.items.controls; track line; let i = $index) {
              <div class="line" [formGroupName]="i">
                <mat-form-field class="line__item">
                  <mat-label>Item</mat-label>
                  <mat-select formControlName="item">
                    @for (p of items(); track p.id) {
                      <mat-option [value]="p.id">{{ p.name }}</mat-option>
                    }
                  </mat-select>
                  <mat-error appFieldError />
                </mat-form-field>
                @if (variantsOf(line.controls.item.value); as variants) {
                  <mat-form-field class="line__size">
                    <mat-label>Colour / size</mat-label>
                    <mat-select formControlName="variant">
                      @for (v of variants; track v.id) {
                        <mat-option [value]="v.id">{{ v.label }}</mat-option>
                      }
                    </mat-select>
                  </mat-form-field>
                } @else {
                  <mat-form-field class="line__size">
                    <mat-label>Size</mat-label>
                    <input matInput formControlName="size" maxlength="20" />
                  </mat-form-field>
                }
                <mat-form-field class="line__qty">
                  <mat-label>Qty</mat-label>
                  <input matInput type="number" min="1" max="50" formControlName="qty" />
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
          @if (stillValid()) {
            <mat-checkbox formControlName="give_anyway">
              Give anyway (the worker's PPE above is still valid)
            </mat-checkbox>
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
      grid-template-columns: minmax(0, 1fr) 140px 76px 40px;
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
export class PpeDialog extends HseRecordDialog<'ppe-issues'> {
  protected readonly kind = 'ppe-issues';
  protected readonly issueLabels = PPE_ISSUE_LABELS;
  protected readonly issueTypes = Object.keys(PPE_ISSUE_LABELS) as PpeIssueType[];
  protected readonly today = businessToday();
  protected readonly maxLines = MAX_LINES;
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly form = this.fb.group({
    issue_type: [this.data.record?.issue_type ?? ('new' as PpeIssueType), Validators.required],
    issued_on: [this.data.record?.issued_on ?? this.today, Validators.required],
    // Required for new PPE; old records may have none.
    reason: [this.data.record?.reason?.id ?? '', this.data.record ? [] : [Validators.required]],
    deduction_amount: [
      this.data.record?.deduction_amount ?? (null as number | null),
      [Validators.min(0), Validators.max(99999.99)],
    ],
    remarks: [this.data.record?.remarks ?? ''],
    give_anyway: [false],
    items: this.fb.array(
      (this.data.record?.items.length ? this.data.record.items : [null]).map((l) => this.line(l)),
    ),
  });

  protected readonly items = computed(() => this.options().ppe_items);
  protected readonly kits = computed(() => this.options().ppe_kits);
  protected readonly noKit = NO_KIT;
  protected readonly kitId = signal(NO_KIT);
  protected readonly reasons = computed(() => this.options().ppe_reasons);
  private readonly reasonId = toSignal(this.form.controls.reason.valueChanges, {
    initialValue: this.form.controls.reason.value,
  });
  protected readonly reason = computed(
    () => this.reasons().find((r) => r.id === this.reasonId()) ?? null,
  );

  /** The item's colours / sizes, or null when it has none (a free Size box then). */
  protected variantsOf(itemId: string): PpeItemOption['variants'] | null {
    const variants = this.items().find((i) => i.id === itemId)?.variants ?? [];
    return variants.length > 0 ? variants : null;
  }

  /** The API said an item is still valid: offer "Give anyway". */
  protected stillValid(): boolean {
    return this.form.controls.items.controls.some((l) =>
      String(l.controls.item.getError('server') ?? '').startsWith('Still valid'),
    );
  }

  private line(l: PpeLine | null) {
    const group = this.fb.group({
      item: [l?.item.id ?? '', Validators.required],
      variant: [l?.variant?.id ?? ''],
      qty: [l?.qty ?? 1, [Validators.required, Validators.min(1), Validators.max(50)]],
      size: [l?.size ?? ''],
    });
    // Another item: its colours / sizes no longer apply.
    group.controls.item.valueChanges.subscribe(() => group.controls.variant.setValue(''));
    return group;
  }

  /** Replace the item lines with the kit's (No kit: one empty line). */
  protected useKit(id: string): void {
    this.kitId.set(id);
    const kit = this.kits().find((k) => k.id === id);
    const lines = this.form.controls.items;
    lines.clear();
    for (const l of kit?.items ?? [null]) {
      const group = this.line(null);
      if (l) {
        group.controls.item.setValue(l.item); // clears the colour / size first
        group.controls.variant.setValue(l.variant ?? '');
        group.controls.qty.setValue(l.qty);
      }
      lines.push(group);
    }
  }

  protected addLine(): void {
    this.form.controls.items.push(this.line(null));
  }

  protected removeLine(index: number): void {
    this.form.controls.items.removeAt(index);
  }

  protected submit(): void {
    if (this.form.controls.give_anyway.value) {
      // Ticked: the "Still valid" messages of the last save must not block this one.
      for (const line of this.form.controls.items.controls) {
        line.controls.item.updateValueAndValidity({ emitEvent: false });
      }
    }
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const deducts = this.reason()?.deducts ?? false;
    this.save(this.form, {
      issue_type: v.issue_type,
      issued_on: v.issued_on,
      ...(v.reason ? { reason: v.reason } : {}),
      deduction_amount: deducts && v.deduction_amount !== null ? Number(v.deduction_amount) : null,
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
    });
  }
}

/** PPE handed to the worker, newest first. */
@Component({
  selector: 'app-ppe-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, Pill, MatButtonModule, MatIconModule, MatProgressBarModule, MatTooltipModule],
  template: `
    <app-card
      nested
      title="PPE issued"
      [subtitle]="isEmpty() ? null : 'Personal protective equipment handed to this worker.'"
    >
      @if (isEmpty()) {
        <app-pill cardStatus>Nothing recorded yet</app-pill>
      }
      @if (canAdd()) {
        <button cardActions mat-stroked-button type="button" (click)="add()">
          <mat-icon>add</mat-icon>
          Issue PPE
        </button>
      }

      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
        </div>
      }
      @if (loading()) {
        <mat-progress-bar mode="indeterminate" aria-label="Loading PPE" />
      } @else if (rows().length > 0) {
        <div class="table-wrap">
          <table class="data-table">
            <caption class="sr-only">
              PPE issues
            </caption>
            <thead>
              <tr>
                <th scope="col">Issued on</th>
                <th scope="col">Type</th>
                <th scope="col">Reason</th>
                <th scope="col">Items</th>
                <th scope="col">Project</th>
                <th scope="col" class="actions"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (p of rows(); track p.id) {
                <tr>
                  <td class="nowrap">{{ date(p.issued_on) }}</td>
                  <td>{{ issueLabels[p.issue_type] }}</td>
                  <td>
                    {{ p.reason?.name ?? '—' }}
                    @if (p.deduction_amount !== null) {
                      <app-pill tone="warning">Pays {{ p.deduction_amount }} AED</app-pill>
                    }
                  </td>
                  <td>
                    <span class="chips">
                      @for (
                        l of p.items;
                        track l.item.id + (l.variant?.id ?? '') + (l.size ?? '')
                      ) {
                        <span class="tag">{{ lineLabel(l) }}</span>
                      }
                    </span>
                  </td>
                  <td>{{ p.project?.code ?? '—' }}</td>
                  <td class="actions">
                    @if (canEdit()) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="edit(p)"
                        aria-label="Edit PPE issue"
                        matTooltip="Edit"
                      >
                        <mat-icon>edit</mat-icon>
                      </button>
                    }
                    @if (canDelete()) {
                      <button
                        mat-icon-button
                        type="button"
                        (click)="remove(p, describe(p))"
                        aria-label="Delete PPE issue"
                        matTooltip="Delete"
                      >
                        <mat-icon>delete</mat-icon>
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-card>
  `,
  styleUrls: ['../../admin/admin.scss', './hse-section.scss'],
})
export class PpeSection extends HseSection<'ppe-issues'> {
  protected readonly kind = 'ppe-issues';
  protected readonly editor = PpeDialog;
  protected readonly noun = 'PPE issue';
  protected readonly issueLabels = PPE_ISSUE_LABELS;

  protected allowed(action: 'add' | 'edit' | 'delete'): boolean {
    return allows(this.employee(), `ppe.given.${action}`);
  }

  protected lineLabel(l: PpeLine): string {
    const detail = l.variant?.label ?? l.size;
    return `${l.item.name} × ${l.qty}${detail ? ' (' + detail + ')' : ''}`;
  }

  protected describe(p: PpeIssue): string {
    return `The PPE issue of ${displayDate(p.issued_on)}`;
  }
}
