import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { FieldError } from '../../shared/forms/field-error';
import { applyServerErrors } from '../../shared/forms/server-errors';
import { apiErrorMessage, apiFieldErrors } from '../../shared/http/api-error';
import { OrgChartGateway, PartKind } from './org-chart.gateway';
import {
  SECTION_COLOURS,
  SECTION_ROWS,
  Section,
  SectionColour,
  SectionRow,
  Tower,
} from './org-chart.models';

export interface ChartPartDialogData {
  readonly kind: PartKind;
  readonly project: string;
  /** The tower or section to change; null to add one. */
  readonly part: Tower | Section | null;
}

/** Add a tower or a section to a project, or change it. Closes with its name. */
@Component({
  selector: 'app-chart-part-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FieldError,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.part ? 'Edit' : 'Add' }} {{ word }}</h2>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-dialog-content>
        <div class="dialog-fields">
          @if (error(); as message) {
            <p class="dialog-error" role="alert">{{ message }}</p>
          }
          @if (!tower) {
            <p class="what">
              A department is a group of people of this project who work together. The chart draws
              it as a coloured block with its name on top. It is not a designation: Project Manager
              or Secretary are posts on the chart, not departments.
            </p>
          }
          <mat-form-field>
            <mat-label>Name</mat-label>
            <input matInput formControlName="name" maxlength="100" autocomplete="off" />
            <mat-hint>For example {{ tower ? 'Tower 1' : 'QA/QC, HSE or Planning' }}.</mat-hint>
            <mat-error appFieldError [messages]="{ required: 'Type the name.' }" />
          </mat-form-field>
          @if (!tower) {
            <mat-form-field>
              <mat-label>Colour</mat-label>
              <mat-select formControlName="colour">
                @for (c of colours; track c.value) {
                  <mat-option [value]="c.value">{{ c.label }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Row on the chart</mat-label>
              <mat-select formControlName="row">
                @for (r of rows; track r.value) {
                  <mat-option [value]="r.value">{{ r.label }}</mat-option>
                }
              </mat-select>
              <mat-hint>Where the block of this department stands in a big team.</mat-hint>
            </mat-form-field>
          }
          @if (data.part) {
            <mat-form-field>
              <mat-label>Order</mat-label>
              <input matInput type="number" min="0" max="999" formControlName="sort_order" />
              <mat-hint>1 comes first.</mat-hint>
              <mat-error appFieldError="Type a number from 0 to 999." />
            </mat-form-field>
            @if (tower) {
              <mat-form-field>
                <mat-label>Status</mat-label>
                <mat-select formControlName="is_active">
                  <mat-option [value]="true">In use</mat-option>
                  <mat-option [value]="false">Not in use</mat-option>
                </mat-select>
              </mat-form-field>
            }
          }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : data.part ? 'Save' : 'Add ' + word }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    /* What a department is, above the first field. */
    .what {
      margin: 0 0 12px;
    }
  `,
})
export class ChartPartDialog {
  protected readonly data = inject<ChartPartDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(OrgChartGateway);
  private readonly ref = inject<MatDialogRef<ChartPartDialog, string>>(MatDialogRef);

  protected readonly tower = this.data.kind === 'towers';
  protected readonly word = this.tower ? 'tower' : 'department';
  protected readonly colours = SECTION_COLOURS;
  protected readonly rows = SECTION_ROWS;

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [this.data.part?.name ?? '', [Validators.required, Validators.pattern(/\S/)]],
    colour: [colourOf(this.data.part)],
    row: [rowOf(this.data.part)],
    sort_order: [
      this.data.part?.sort_order ?? 0,
      [Validators.required, Validators.min(0), Validators.max(999)],
    ],
    is_active: [this.data.part && 'is_active' in this.data.part ? this.data.part.is_active : true],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const name = v.name.trim();
    this.saving.set(true);
    this.error.set(null);
    this.gateway
      .savePart(this.data.kind, this.data.part?.id ?? null, {
        name,
        ...(this.data.part ? { sort_order: v.sort_order } : { project: this.data.project }),
        ...(this.tower ? { is_active: v.is_active } : { colour: v.colour, row: v.row }),
      })
      .subscribe({
        next: () => this.ref.close(name),
        error: (err: unknown) => {
          this.saving.set(false);
          const fields = apiFieldErrors(err);
          const left = applyServerErrors(this.form, fields);
          if (left.length > 0) this.error.set(left.join(' '));
          else if (Object.keys(fields).length === 0) {
            this.error.set(apiErrorMessage(err, `Could not save the ${this.word}.`));
          }
        },
      });
  }
}

function colourOf(part: Tower | Section | null): SectionColour {
  return part && 'colour' in part ? part.colour : 'blue';
}

function rowOf(part: Tower | Section | null): SectionRow {
  return part && 'row' in part ? part.row : 'above';
}
