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
  Package,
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
  /** The package, tower or department to change; null to add one. */
  readonly part: Package | Tower | Section | null;
  /** The packages and towers of the project: a tower chooses its package, a package its towers. */
  readonly packages: readonly Package[];
  readonly towers: readonly Tower[];
}

const WORDS: Readonly<Record<PartKind, string>> = {
  packages: 'package',
  towers: 'tower',
  sections: 'department',
};

const EXAMPLES: Readonly<Record<PartKind, string>> = {
  packages: 'Package T1, or GF to B5',
  towers: 'Tower 1',
  sections: 'QA/QC, HSE or Planning',
};

/** Add a package, a tower or a department to a project, or change it. Closes with its name. */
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
          @if (department) {
            <p class="what">
              A department is a group of people of this project who work together. The chart draws
              it as a coloured block with its name on top. It is not a designation: Project Manager
              or Secretary are posts on the chart, not departments.
            </p>
          }
          @if (pack) {
            <p class="what">
              A package is a part of the project that one team builds: one tower, or several
              buildings together. A post on the chart can belong to a package.
            </p>
          }
          <mat-form-field>
            <mat-label>Name</mat-label>
            <input matInput formControlName="name" maxlength="100" autocomplete="off" />
            <mat-hint>For example {{ example }}.</mat-hint>
            <mat-error appFieldError [messages]="{ required: 'Type the name.' }" />
          </mat-form-field>
          @if (pack && data.towers.length > 0) {
            <mat-form-field>
              <mat-label>Towers of this package</mat-label>
              <mat-select formControlName="towers" multiple>
                @for (t of data.towers; track t.id) {
                  <mat-option [value]="t.id">{{ towerLabel(t) }}</mat-option>
                }
              </mat-select>
              <mat-hint
                >A tower is part of one package only: a tower you tick here leaves the package it
                was in.</mat-hint
              >
            </mat-form-field>
          }
          @if (tower && packages.length > 0) {
            <mat-form-field>
              <mat-label>Package</mat-label>
              <mat-select formControlName="package">
                <mat-option value="">No package</mat-option>
                @for (p of packages; track p.id) {
                  <mat-option [value]="p.id">{{ p.name }}</mat-option>
                }
              </mat-select>
              <mat-hint>The posts of this tower are in this package too.</mat-hint>
            </mat-form-field>
          }
          @if (department) {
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
            @if (!department) {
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
    /* What a department or a package is, above the first field. */
    .what {
      margin: 0 0 12px;
    }
    /* A hint must not touch the label of the next field. */
    mat-form-field:has(mat-hint) {
      margin-bottom: 10px;
    }
  `,
})
export class ChartPartDialog {
  protected readonly data = inject<ChartPartDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(OrgChartGateway);
  private readonly ref = inject<MatDialogRef<ChartPartDialog, string>>(MatDialogRef);

  protected readonly pack = this.data.kind === 'packages';
  protected readonly tower = this.data.kind === 'towers';
  protected readonly department = this.data.kind === 'sections';
  protected readonly word = WORDS[this.data.kind];
  protected readonly example = EXAMPLES[this.data.kind];
  /** A package that is not in use stays only for the tower that is in it. */
  protected readonly packages = this.data.packages.filter(
    (p) => p.is_active || p.id === packageOf(this.data.part),
  );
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
    /** Of a tower; '' = no package. */
    package: [packageOf(this.data.part) ?? ''],
    /** Of a package: the towers that are part of it. */
    towers: [
      this.pack && this.data.part
        ? this.data.towers.filter((t) => t.package === this.data.part?.id).map((t) => t.id)
        : ([] as string[]),
    ],
  });
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  /** A tower in the list of a package: with the package it is in now, when that is another one. */
  protected towerLabel(tower: Tower): string {
    const other =
      tower.package && tower.package !== this.data.part?.id
        ? this.data.packages.find((p) => p.id === tower.package)
        : undefined;
    return other ? `${tower.name} (now in ${other.name})` : tower.name;
  }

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
        ...(this.department ? { colour: v.colour, row: v.row } : { is_active: v.is_active }),
        ...(this.tower ? { package: v.package || null } : {}),
        ...(this.pack ? { towers: v.towers } : {}),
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

function colourOf(part: Package | Tower | Section | null): SectionColour {
  return part && 'colour' in part ? part.colour : 'blue';
}

function rowOf(part: Package | Tower | Section | null): SectionRow {
  return part && 'row' in part ? part.row : 'above';
}

function packageOf(part: Package | Tower | Section | null): string | null {
  return part && 'package' in part ? part.package : null;
}
