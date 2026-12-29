import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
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
import { SubcontractorPpeIssue } from '../ppe.models';

export interface SubcontractorPpeDialogData {
  /** The record to change; null to give new PPE. */
  readonly issue: SubcontractorPpeIssue | null;
  /** Project picked in the top bar, used for new PPE. */
  readonly project: string | null;
}

/** Value of "No kit" (mat-select treats null as nothing chosen). */
const NO_KIT = '-';
const MAX_LINES = 30;
/** The usual reason for PPE given to subcontractor workers (seeded PPE reason). */
const SUBCONTRACTOR_REASON = 'issued to subcontractor';

/** Give PPE to a subcontractor worker, or change it: company, worker, date, reason, lines. */
@Component({
  selector: 'app-subcontractor-ppe-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DateInput,
    FieldError,
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    SelectSearch,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ data.issue ? 'Edit subcontractor PPE' : 'Give PPE to a subcontractor worker' }}
    </h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          @if (!data.issue) {
            <mat-form-field>
              <mat-label>Project</mat-label>
              <mat-select formControlName="project">
                @for (p of projects(); track p.id) {
                  <mat-option [value]="p.id">{{ label(p) }}</mat-option>
                }
              </mat-select>
              <mat-error appFieldError="Choose the project." />
            </mat-form-field>
          }
          <mat-form-field>
            <mat-label>Company</mat-label>
            <input
              matInput
              formControlName="subcontractor"
              maxlength="150"
              [matAutocomplete]="companies"
            />
            <mat-autocomplete #companies="matAutocomplete">
              @for (c of companyMatches(); track c.id) {
                <mat-option [value]="c.name">{{ c.name }}</mat-option>
              }
            </mat-autocomplete>
            <mat-hint>Pick one from the list, or type a new company.</mat-hint>
            <mat-error appFieldError="Type the subcontractor company." />
          </mat-form-field>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Worker name</mat-label>
              <input matInput formControlName="worker_name" maxlength="150" />
              <mat-error appFieldError="Type the worker's name." />
            </mat-form-field>
            <mat-form-field>
              <mat-label>ID / tally no</mat-label>
              <input matInput formControlName="worker_id_no" maxlength="50" />
              <mat-error appFieldError />
            </mat-form-field>
          </div>
          <div class="dialog-fields__row">
            <mat-form-field>
              <mat-label>Date</mat-label>
              <input matInput type="date" formControlName="issued_on" [max]="today" />
              <mat-error appFieldError [messages]="{ required: 'Enter the date.' }" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Reason</mat-label>
              <mat-select formControlName="reason">
                @for (r of reasons(); track r.id) {
                  <mat-option [value]="r.id">{{ r.name }}</mat-option>
                }
              </mat-select>
              <mat-error appFieldError="Choose why the PPE is given." />
            </mat-form-field>
          </div>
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
                  ? 'The subcontractor is charged for this. Type the amount.'
                  : 'Empty = the usual ' + reason()?.deduction_amount + ' AED.'
              }}</mat-hint>
              <mat-error appFieldError />
            </mat-form-field>
          }
          @if (!data.issue && kits().length > 0) {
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
                <mat-form-field>
                  <mat-label>Item</mat-label>
                  <mat-select formControlName="item">
                    @for (p of items(); track p.id) {
                      <mat-option [value]="p.id">{{ p.name }}</mat-option>
                    }
                  </mat-select>
                  <mat-error appFieldError="Choose the item." />
                </mat-form-field>
                @if (variantsOf(line.controls.item.value); as variants) {
                  <mat-form-field>
                    <mat-label>Colour / size</mat-label>
                    <mat-select formControlName="variant">
                      @for (v of variants; track v.id) {
                        <mat-option [value]="v.id">{{ v.label }}</mat-option>
                      }
                    </mat-select>
                  </mat-form-field>
                } @else {
                  <mat-form-field>
                    <mat-label>Size</mat-label>
                    <input matInput formControlName="size" maxlength="20" />
                  </mat-form-field>
                }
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
      grid-template-columns: minmax(0, 1fr) 170px 76px 40px;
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
export class SubcontractorPpeDialog {
  protected readonly data = inject<SubcontractorPpeDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(PpeGateway);
  private readonly auth = inject(AuthService);
  private readonly ref =
    inject<MatDialogRef<SubcontractorPpeDialog, SubcontractorPpeIssue>>(MatDialogRef);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly label = projectLabel;
  protected readonly today = businessToday();
  protected readonly maxLines = MAX_LINES;

  private readonly allProjects = inject(ProjectContextService).projects;
  /** Projects where the user may give PPE to subcontractors. */
  protected readonly projects = computed(() =>
    this.allProjects().filter((p) => this.auth.can('ppe.subcontractors.add', p.id)),
  );
  private readonly options = toSignal(
    inject(HseGateway)
      .options()
      .pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );
  protected readonly items = computed(() => this.options().ppe_items);
  protected readonly kits = computed(() => this.options().ppe_kits);
  protected readonly noKit = NO_KIT;
  protected readonly kitId = signal(NO_KIT);
  protected readonly reasons = computed(() => this.options().ppe_reasons);
  private readonly companies = toSignal(
    this.gateway.subcontractors().pipe(catchError(() => of([]))),
    { initialValue: [] },
  );

  protected readonly form = this.fb.group({
    project: [this.data.project ?? '', this.data.issue ? [] : [Validators.required]],
    subcontractor: [this.data.issue?.subcontractor?.name ?? '', Validators.required],
    worker_name: [this.data.issue?.worker_name ?? '', Validators.required],
    worker_id_no: [this.data.issue?.worker_id_no ?? ''],
    issued_on: [this.data.issue?.issued_on ?? this.today, Validators.required],
    reason: [this.data.issue?.reason?.id ?? '', this.data.issue ? [] : [Validators.required]],
    deduction_amount: [
      this.data.issue?.deduction_amount ?? (null as number | null),
      [Validators.min(0), Validators.max(99999.99)],
    ],
    remarks: [this.data.issue?.remarks ?? ''],
    items: this.fb.array(
      (this.data.issue?.items.length
        ? this.data.issue.items.map((l) => ({
            item: l.item.id,
            variant: l.variant?.id ?? '',
            qty: l.qty,
            size: l.size ?? '',
          }))
        : [null]
      ).map((l) => this.line(l)),
    ),
  });

  private readonly companyText = toSignal(this.form.controls.subcontractor.valueChanges, {
    initialValue: this.form.controls.subcontractor.value,
  });
  protected readonly companyMatches = computed(() => {
    const text = this.companyText().trim().toLowerCase();
    return this.companies()
      .filter((c) => c.name.toLowerCase().includes(text))
      .slice(0, 20);
  });
  private readonly reasonId = toSignal(this.form.controls.reason.valueChanges, {
    initialValue: this.form.controls.reason.value,
  });
  protected readonly reason = computed(
    () => this.reasons().find((r) => r.id === this.reasonId()) ?? null,
  );

  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // New PPE: start with the subcontractor reason once the reasons are loaded.
    // Only one project to choose from: choose it.
    effect(() => {
      const only = this.projects().length === 1 ? this.projects()[0].id : null;
      untracked(() => {
        if (!this.data.issue && only && this.form.controls.project.value === '') {
          this.form.controls.project.setValue(only);
        }
      });
    });
    effect(() => {
      const usual = this.reasons().find((r) => r.name.toLowerCase() === SUBCONTRACTOR_REASON);
      untracked(() => {
        if (!this.data.issue && usual && this.form.controls.reason.value === '') {
          this.form.controls.reason.setValue(usual.id);
        }
      });
    });
  }

  /** The item's colours / sizes, or null when it has none (a free Size box then). */
  protected variantsOf(itemId: string): PpeItemOption['variants'] | null {
    const variants = this.items().find((i) => i.id === itemId)?.variants ?? [];
    return variants.length > 0 ? variants : null;
  }

  private line(l: { item: string; variant: string; qty: number; size: string } | null) {
    const group = this.fb.group({
      item: [l?.item ?? '', Validators.required],
      variant: [l?.variant ?? ''],
      qty: [l?.qty ?? 1, [Validators.required, Validators.min(1), Validators.max(50)]],
      size: [l?.size ?? ''],
    });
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
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const deducts = this.reason()?.deducts ?? false;
    const payload = {
      ...(this.data.issue ? {} : { project: v.project }),
      subcontractor: v.subcontractor.trim(),
      worker_name: v.worker_name.trim(),
      worker_id_no: v.worker_id_no.trim() || null,
      issued_on: v.issued_on,
      ...(v.reason ? { reason: v.reason } : {}),
      deduction_amount: deducts && v.deduction_amount !== null ? Number(v.deduction_amount) : null,
      remarks: v.remarks.trim() || null,
      items: v.items.map((l) => {
        const variant = this.variantsOf(l.item)?.find((x) => x.id === l.variant) ?? null;
        return {
          item: l.item,
          variant: variant?.id ?? null,
          qty: Number(l.qty),
          size: variant ? variant.size : l.size.trim() || null,
        };
      }),
    };
    this.saving.set(true);
    this.error.set(null);
    const request = this.data.issue
      ? this.gateway.updateSubcontractorIssue(this.data.issue.id, payload)
      : this.gateway.createSubcontractorIssue(payload);
    request.subscribe({
      next: (saved) => this.ref.close(saved),
      error: (err: unknown) => {
        this.saving.set(false);
        const fields = apiFieldErrors(err);
        let shown = false;
        const keys = [
          'project',
          'subcontractor',
          'worker_name',
          'worker_id_no',
          'issued_on',
          'reason',
          'deduction_amount',
        ] as const;
        for (const key of keys) {
          if (fields[key]) {
            this.form.controls[key].setErrors({ server: fields[key] });
            shown = true;
          }
        }
        this.form.controls.items.controls.forEach((line, i) => {
          for (const key of ['item', 'qty'] as const) {
            const message = fields[`items.${i}.${key}`];
            if (message) {
              line.controls[key].setErrors({ server: message });
              shown = true;
            }
          }
        });
        if (!shown) this.error.set(apiErrorMessage(err, 'Could not save the PPE.'));
      },
    });
  }
}
