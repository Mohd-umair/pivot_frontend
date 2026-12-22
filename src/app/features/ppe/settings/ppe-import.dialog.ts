import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';

import { FileUpload } from '../../../shared/files/file-upload';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { Pill } from '../../../shared/ui/pill';
import { PpeGateway } from '../ppe.gateway';
import {
  PPE_CATEGORIES,
  PpeImport,
  PpeImportCounts,
  PpeImportField,
  PpeImportMapping,
  PpeImportOptions,
} from '../ppe.models';

const MAX_MB = 5;

/** Value of the Not in file option (mat-select treats null as "nothing chosen"). */
const NOT_IN_FILE = -1;

/** Header rows offered in the "Column names are on row" list. */
const HEADER_ROWS = Array.from({ length: 30 }, (_, i) => i + 1);

/**
 * Import PPE items, variants and ERP item codes from any Excel file:
 * 1. choose the file, 2. check the sheet and the row with the column names,
 * 3. Match columns (each detail -> an Excel column, or Not in file),
 * 4. read the preview, 5. Import. Every change re-runs the preview on the
 * server; nothing is saved until Import. Closes with the saved counts.
 */
@Component({
  selector: 'app-ppe-import-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    FileUpload,
    MatButtonModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatSelectModule,
    Pill,
  ],
  template: `
    <h2 mat-dialog-title>Import PPE items from Excel</h2>

    <mat-dialog-content>
      <div class="bar">
        @if (busy()) {
          <mat-progress-bar mode="indeterminate" aria-label="Reading the file" />
        }
      </div>

      @if (error(); as message) {
        <div class="error-banner" role="alert">
          <mat-icon aria-hidden="true">error</mat-icon>
          {{ message }}
        </div>
      }

      <app-file-upload
        accept=".xlsx"
        [maxBytes]="maxBytes"
        [check]="xlsxCheck"
        [file]="file()"
        [progress]="uploading() ? 100 : null"
        [removable]="false"
        [disabled]="busy()"
        placeholder="Drop the Excel (.xlsx) file here, or click to choose it"
        [hint]="'Any layout: you match the columns in the next step. Up to ' + maxMb + ' MB.'"
        [status]="uploading() ? 'uploading…' : 'uploaded'"
        (picked)="upload($event)"
      />

      @if (summary(); as s) {
        <div class="where">
          <mat-form-field>
            <mat-label>Sheet</mat-label>
            <mat-select
              [value]="s.sheet"
              [disabled]="busy()"
              (selectionChange)="reread({ sheet: $event.value })"
            >
              @for (name of s.sheets; track name) {
                <mat-option [value]="name">{{ name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Column names are on row</mat-label>
            <mat-select
              [value]="s.header_row"
              [disabled]="busy()"
              (selectionChange)="reread({ header_row: $event.value })"
            >
              @for (n of headerRows(); track n) {
                <mat-option [value]="n">{{ n }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>

        <app-card title="Match columns" nested>
          <p class="muted">
            For each detail, choose the Excel column that holds it. Choose Not in file when the file
            does not have it.
          </p>
          <div class="mapping">
            @for (field of s.fields; track field.key) {
              <mat-form-field>
                <mat-label>{{ field.label }}{{ field.required ? ' *' : '' }}</mat-label>
                <mat-select
                  [value]="s.mapping[field.key] ?? notInFile"
                  [disabled]="busy()"
                  (selectionChange)="match(field.key, $event.value)"
                >
                  <mat-option [value]="notInFile">Not in file</mat-option>
                  @for (h of s.headers; track h.index) {
                    <mat-option [value]="h.index">{{ h.name }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
            }
          </div>
          <mat-checkbox
            [checked]="s.parse_description"
            [disabled]="busy()"
            (change)="preview({ parse_description: $event.checked })"
          >
            Take size and For from the description
          </mat-checkbox>
          <p class="muted small">
            Tick this when sizes and labour or staff are written inside the item name, for example
            “SAFETY SHOE FOR LABOUR - SIZE 42”.
          </p>
        </app-card>

        @if (!s.counts && (s.mapping.item ?? null) === null) {
          <p class="empty">Choose the column that holds the Item name to see the preview.</p>
        }

        @if (s.counts; as c) {
          <app-card title="Preview" nested>
            <ng-container ngProjectAs="[cardStatus]">
              <app-pill tone="success">{{ c.new_items }} new item(s)</app-pill>
              <app-pill tone="info">{{ c.updated_items }} item(s) updated</app-pill>
              <app-pill tone="success">{{ c.new_variants }} new variant(s)</app-pill>
              <app-pill tone="info">{{ c.updated_variants }} variant(s) updated</app-pill>
              @if (problems().length > 0) {
                <app-pill tone="warning">{{ problems().length }} row(s) skipped</app-pill>
              }
            </ng-container>

            @if (problems().length > 0) {
              <ul class="problems">
                @for (p of problems(); track $index) {
                  <li>
                    <strong>Row {{ p.row }}:</strong>
                    {{ p.message }}
                  </li>
                }
              </ul>
            }

            @if (rows().length > 0) {
              <div class="table-wrap">
                <table class="data-table">
                  <caption class="sr-only">
                    First rows that will be imported
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Row</th>
                      <th scope="col">Item</th>
                      <th scope="col">ERP item code</th>
                      <th scope="col">Colour</th>
                      <th scope="col">Size</th>
                      <th scope="col">For</th>
                      <th scope="col">Unit</th>
                      <th scope="col">Validity (days)</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (r of rows(); track r.row) {
                      <tr>
                        <td>{{ r.row }}</td>
                        <td>{{ r.item }}</td>
                        <td>{{ r.erp_item_code ?? '–' }}</td>
                        <td>{{ r.colour ?? '–' }}</td>
                        <td>{{ r.size ?? '–' }}</td>
                        <td>{{ categoryLabel(r.category) }}</td>
                        <td>{{ r.unit ?? '–' }}</td>
                        <td>{{ r.validity_days ?? '–' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (batch()!.ok_rows > rows().length) {
                <p class="muted small">
                  Showing the first {{ rows().length }} of {{ batch()!.ok_rows }} rows.
                </p>
              }
            } @else {
              <p class="empty">No rows can be imported with these columns.</p>
            }
          </app-card>
        }
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close [disabled]="saving()">Cancel</button>
      <button mat-flat-button type="button" [disabled]="!ready() || busy()" (click)="confirm()">
        <mat-icon>upload</mat-icon>
        Import
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content {
      display: grid;
      gap: 16px;
    }
    .bar {
      min-height: 4px;
    }
    .where {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 0 12px;
    }
    .mapping {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 0 12px;
      margin-top: 8px;
    }
    .small {
      font-size: 0.85em;
      margin: 4px 0 0;
    }
    .problems {
      margin: 0 0 12px;
      padding-left: 20px;
      max-height: 160px;
      overflow: auto;
    }
  `,
})
export class PpeImportDialog {
  private readonly gateway = inject(PpeGateway);
  private readonly ref = inject<MatDialogRef<PpeImportDialog, PpeImportCounts>>(MatDialogRef);

  protected readonly maxMb = MAX_MB;
  protected readonly notInFile = NOT_IN_FILE;
  protected readonly maxBytes = MAX_MB * 1024 * 1024;

  protected readonly file = signal<File | null>(null);
  protected readonly batch = signal<PpeImport | null>(null);
  protected readonly uploading = signal(false);
  protected readonly analysing = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly busy = computed(() => this.uploading() || this.analysing() || this.saving());
  protected readonly summary = computed(() => this.batch()?.summary ?? null);
  protected readonly rows = computed(() => this.summary()?.preview ?? []);
  protected readonly problems = computed(() => this.summary()?.errors ?? []);
  protected readonly ready = computed(
    () => this.batch()?.status === 'previewed' && this.summary()?.ready === true,
  );
  protected readonly headerRows = computed(() => {
    const current = this.summary()?.header_row ?? 1;
    return HEADER_ROWS.includes(current) ? HEADER_ROWS : [...HEADER_ROWS, current];
  });

  protected readonly xlsxCheck = (file: File): string | null => {
    if (!file.name.toLowerCase().endsWith('.xlsx')) return 'Choose an Excel file (.xlsx).';
    if (file.size === 0) return 'The file is empty.';
    if (file.size > this.maxBytes) return `The file is larger than ${MAX_MB} MB.`;
    return null;
  };

  protected categoryLabel(value: string | null): string {
    return PPE_CATEGORIES.find((c) => c.value === value)?.label ?? 'Anyone';
  }

  /** Upload the file, then preview straight away with the suggested sheet, row and columns. */
  protected upload(file: File): void {
    this.file.set(file);
    this.batch.set(null);
    this.error.set(null);
    this.uploading.set(true);
    this.gateway.uploadImport(file).subscribe({
      next: (batch) => {
        this.uploading.set(false);
        this.batch.set(batch);
        this.preview({});
      },
      error: (err: unknown) => {
        this.uploading.set(false);
        this.error.set(apiErrorMessage(err, 'Could not read this file.'));
      },
    });
  }

  /** Another sheet or header row: the columns change, so ask for a fresh suggestion. */
  protected reread(change: Partial<Pick<PpeImportOptions, 'sheet' | 'header_row'>>): void {
    this.preview({ ...change, mapping: undefined }, false);
  }

  protected match(field: PpeImportField, column: number): void {
    const current = this.summary()?.mapping ?? {};
    this.preview({ mapping: { ...current, [field]: column === NOT_IN_FILE ? null : column } });
  }

  /** Preview again with the current choices plus `change`. */
  protected preview(change: Partial<PpeImportOptions>, keepMapping = true): void {
    const batch = this.batch();
    const s = batch?.summary;
    if (!batch || !s) return;
    const mapping: PpeImportMapping | undefined = keepMapping
      ? (change.mapping ?? s.mapping)
      : undefined;
    const options: PpeImportOptions = {
      sheet: change.sheet ?? s.sheet,
      header_row: change.header_row ?? s.header_row,
      parse_description: change.parse_description ?? s.parse_description,
      ...(mapping ? { mapping } : {}),
    };
    this.analysing.set(true);
    this.error.set(null);
    this.gateway.analyseImport(batch.id, options).subscribe({
      next: (updated) => {
        this.analysing.set(false);
        this.batch.set(updated);
      },
      error: (err: unknown) => {
        this.analysing.set(false);
        this.error.set(apiErrorMessage(err, 'Could not read the file with these choices.'));
      },
    });
  }

  protected confirm(): void {
    const batch = this.batch();
    if (!batch || !this.ready()) return;
    this.saving.set(true);
    this.error.set(null);
    this.gateway.confirmImport(batch.id).subscribe({
      next: (done) => {
        this.saving.set(false);
        const counts = done.summary?.counts;
        this.ref.close(
          counts ?? { new_items: 0, updated_items: 0, new_variants: 0, updated_variants: 0 },
        );
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Could not import the file.'));
      },
    });
  }
}
