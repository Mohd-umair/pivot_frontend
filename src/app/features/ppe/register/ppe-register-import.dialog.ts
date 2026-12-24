import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';

import { saveBlob } from '../../../shared/files/file-viewer';
import { FileUpload } from '../../../shared/files/file-upload';
import { apiErrorMessage } from '../../../shared/http/api-error';
import { Card } from '../../../shared/ui/card';
import { Pill } from '../../../shared/ui/pill';
import { displayDate } from '../../../shared/util/dates';
import { HseGateway } from '../../hse/hse.gateway';
import { EMPTY_HSE_OPTIONS } from '../../hse/hse.models';
import { PpeGateway } from '../ppe.gateway';
import {
  PpeRegisterImport,
  PpeRegisterImportCounts,
  PpeRegisterImportField,
  PpeRegisterImportOptions,
  PpeRegisterImportPreviewRow,
} from '../ppe.models';

const MAX_MB = 10;

/** Value of the "none" options (mat-select treats null as "nothing chosen"). */
const NOT_IN_FILE = -1;
const NONE = '-';

/** Header rows offered in the "Row with the column names" list. */
const HEADER_ROWS = Array.from({ length: 30 }, (_, i) => i + 1);

export interface PpeRegisterImportDialogData {
  /** Projects the user may give PPE on. */
  readonly projects: readonly { readonly id: string; readonly label: string }[];
  /** The project chosen in the top bar, when the user may give PPE there. */
  readonly project: string | null;
}

/**
 * Import an old site PPE register (Excel, one row per item given, like form
 * PR-029-01-F02): 1. choose the file, 2. the project, sheet and header row,
 * 3. match the columns, 4. check what each PPE description and reason in the
 * file means, 5. read the preview and the problems, 6. Import. Every change
 * checks the file again on the server; nothing is saved until Import.
 * Closes with the saved counts.
 */
@Component({
  selector: 'app-ppe-register-import-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Card,
    DecimalPipe,
    FileUpload,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
    Pill,
  ],
  template: `
    <h2 mat-dialog-title>Import old PPE registers</h2>

    <mat-dialog-content>
      <div class="bar">
        @if (busy()) {
          <mat-progress-bar mode="indeterminate" aria-label="Checking the file" />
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
        placeholder="Drop the site's PPE register (.xlsx) here, or click to choose it"
        [hint]="
          'One row per item given, like the site register (PR-029-01-F02). Up to ' + maxMb + ' MB.'
        "
        [status]="uploading() ? 'uploading…' : 'uploaded'"
        (picked)="upload($event)"
      />

      @if (summary(); as s) {
        <div class="where">
          <mat-form-field>
            <mat-label>Project</mat-label>
            <mat-select
              [value]="project()"
              [disabled]="busy()"
              (selectionChange)="project.set($event.value); check({})"
            >
              @for (p of data.projects; track p.id) {
                <mat-option [value]="p.id">{{ p.label }}</mat-option>
              }
            </mat-select>
            <mat-hint>Where this PPE was given.</mat-hint>
          </mat-form-field>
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
            <mat-label>Row with the column names</mat-label>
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

        @if (!project()) {
          <p class="empty">Choose the Project the PPE was given on.</p>
        }

        <app-card title="Match columns" nested>
          <p class="muted">
            For each detail, choose the Excel column that holds it. Choose Not in file when the file
            does not have it.
          </p>
          <div class="grid">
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
          @if (s.missing?.length) {
            <p class="warn">Match these columns to continue: {{ s.missing!.join(', ') }}.</p>
          }
        </app-card>

        @if (s.descriptions?.length) {
          <app-card title="PPE in the file" nested>
            <p class="muted">
              The item and colour each description means. The colour / size is then picked from each
              row's size.
            </p>
            <div class="table-wrap">
              <table class="data-table">
                <caption class="sr-only">
                  PPE descriptions in the file
                </caption>
                <thead>
                  <tr>
                    <th scope="col">In the file</th>
                    <th scope="col" class="num">Rows</th>
                    <th scope="col">Item</th>
                    <th scope="col">Colour</th>
                  </tr>
                </thead>
                <tbody>
                  @for (d of s.descriptions; track d.key) {
                    <tr>
                      <td class="wrap">{{ d.text }}</td>
                      <td class="num">{{ d.rows | number }}</td>
                      <td>
                        <mat-form-field class="cell" subscriptSizing="dynamic">
                          <mat-select
                            [value]="d.item?.id ?? none"
                            [disabled]="busy()"
                            [attr.aria-label]="'Item for ' + d.text"
                            (selectionChange)="chooseItem(d.key, $event.value)"
                          >
                            <mat-option [value]="none">Not matched (skip these rows)</mat-option>
                            @for (i of items(); track i.id) {
                              <mat-option [value]="i.id">{{ i.name }}</mat-option>
                            }
                          </mat-select>
                        </mat-form-field>
                      </td>
                      <td>
                        @if (d.item && d.colours.length > 0) {
                          <mat-form-field class="cell" subscriptSizing="dynamic">
                            <mat-select
                              [value]="d.colour ?? none"
                              [disabled]="busy()"
                              [attr.aria-label]="'Colour for ' + d.text"
                              (selectionChange)="chooseColour(d.key, $event.value)"
                            >
                              <mat-option [value]="none">Not set</mat-option>
                              @for (c of d.colours; track c) {
                                <mat-option [value]="c">{{ c }}</mat-option>
                              }
                            </mat-select>
                          </mat-form-field>
                        } @else {
                          <span class="muted">—</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </app-card>
        }

        @if (s.reason_texts?.length) {
          <app-card title="Reasons in the file" nested>
            <div class="table-wrap">
              <table class="data-table">
                <caption class="sr-only">
                  Reasons in the file
                </caption>
                <thead>
                  <tr>
                    <th scope="col">In the file</th>
                    <th scope="col" class="num">Rows</th>
                    <th scope="col">Our reason</th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of s.reason_texts; track r.key) {
                    <tr>
                      <td class="wrap">{{ r.text }}</td>
                      <td class="num">{{ r.rows | number }}</td>
                      <td>
                        <mat-form-field class="cell" subscriptSizing="dynamic">
                          <mat-select
                            [value]="r.reason?.id ?? none"
                            [disabled]="busy()"
                            [attr.aria-label]="'Reason for ' + r.text"
                            (selectionChange)="chooseReason(r.key, $event.value)"
                          >
                            <mat-option [value]="none">Not matched (skip these rows)</mat-option>
                            @for (o of reasons(); track o.id) {
                              <mat-option [value]="o.id">{{ o.name }}</mat-option>
                            }
                          </mat-select>
                        </mat-form-field>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </app-card>
        }

        @if (s.counts) {
          <app-card title="Rows without a reason" nested>
            <div class="grid">
              <mat-form-field>
                <mat-label>First time</mat-label>
                <mat-select
                  [value]="s.first_reason?.id ?? none"
                  [disabled]="busy()"
                  (selectionChange)="check({ first_reason: orNull($event.value) })"
                >
                  <mat-option [value]="none">Not set</mat-option>
                  @for (o of reasons(); track o.id) {
                    <mat-option [value]="o.id">{{ o.name }}</mat-option>
                  }
                </mat-select>
                <mat-hint>A worker's first row for an item.</mat-hint>
              </mat-form-field>
              <mat-form-field>
                <mat-label>Later times</mat-label>
                <mat-select
                  [value]="s.again_reason?.id ?? none"
                  [disabled]="busy()"
                  (selectionChange)="check({ again_reason: orNull($event.value) })"
                >
                  <mat-option [value]="none">Not set</mat-option>
                  @for (o of reasons(); track o.id) {
                    <mat-option [value]="o.id">{{ o.name }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
              <mat-form-field>
                <mat-label>Deduction when the file has no amount (AED)</mat-label>
                <input
                  matInput
                  type="number"
                  min="0"
                  step="0.01"
                  [value]="s.default_deduction ?? ''"
                  [disabled]="busy()"
                  (change)="setDeduction($any($event.target).value)"
                />
                <mat-hint>For rows marked YES or DEDUCTION without an amount.</mat-hint>
              </mat-form-field>
            </div>
          </app-card>

          <app-card title="Preview" nested>
            <ng-container ngProjectAs="[cardStatus]">
              <app-pill tone="success">{{ s.counts.rows | number }} rows to import</app-pill>
              <app-pill tone="info">{{ s.counts.workers | number }} workers</app-pill>
              @if (s.counts.deductions > 0) {
                <app-pill tone="warning">{{ s.counts.deductions | number }} deductions</app-pill>
              }
              @if (s.counts.already_in_app > 0) {
                <app-pill tone="neutral"
                  >{{ s.counts.already_in_app | number }} already in the app</app-pill
                >
              }
              @if (s.counts.errors > 0) {
                <app-pill tone="danger">{{ s.counts.errors | number }} with problems</app-pill>
              }
            </ng-container>

            @if (problems().length > 0) {
              <div class="problems-head">
                <strong>Rows that will not be imported</strong>
                <button
                  mat-stroked-button
                  type="button"
                  [disabled]="downloading()"
                  (click)="downloadErrors()"
                >
                  <mat-icon>download</mat-icon>
                  Download rows not imported
                </button>
              </div>
              <ul class="problems">
                @for (p of problems(); track $index) {
                  <li>
                    <strong>Row {{ p.row }}:</strong>
                    {{ p.message }}
                  </li>
                }
              </ul>
              @if (s.counts.errors > problems().length) {
                <p class="muted small">
                  Showing the first {{ problems().length }} of {{ s.counts.errors | number }}. The
                  download has them all.
                </p>
              }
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
                      <th scope="col">Worker</th>
                      <th scope="col">Date</th>
                      <th scope="col">PPE</th>
                      <th scope="col" class="num">Qty</th>
                      <th scope="col">Reason</th>
                      <th scope="col" class="num">Deduction</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (r of rows(); track r.row) {
                      <tr>
                        <td>{{ r.row }}</td>
                        <td>
                          {{ r.name }}
                          <div class="mono muted small">{{ r.employee_no }}</div>
                        </td>
                        <td class="nowrap">{{ date(r.issued_on) }}</td>
                        <td class="wrap">
                          {{ r.item }}
                          @if (details(r); as d) {
                            <span class="muted">· {{ d }}</span>
                          }
                        </td>
                        <td class="num">{{ r.qty }}</td>
                        <td class="wrap">{{ r.reason }}</td>
                        <td class="num">
                          {{ r.deduction === null ? '—' : (r.deduction | number: '1.2-2') }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (s.counts.rows > rows().length) {
                <p class="muted small">
                  Showing the first {{ rows().length }} of {{ s.counts.rows | number }} rows.
                </p>
              }
            } @else {
              <p class="empty">No rows can be imported with these choices.</p>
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
  styleUrls: ['../../admin/admin.scss', '../../hse/ui/register.scss'],
  styles: `
    mat-dialog-content {
      display: grid;
      gap: 16px;
    }
    .bar {
      min-height: 4px;
    }
    .where,
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
      gap: 0 12px;
      margin-top: 8px;
    }
    .cell {
      width: 100%;
      min-width: 180px;
    }
    .data-table th.num,
    .data-table td.num {
      text-align: right;
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
    }
    .small {
      font-size: 0.85em;
      margin: 4px 0 0;
    }
    .warn {
      color: var(--mat-sys-error);
      margin: 4px 0 0;
    }
    .problems-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 8px;
    }
    .problems {
      margin: 0 0 12px;
      padding-left: 20px;
      max-height: 180px;
      overflow: auto;
    }
  `,
})
export class PpeRegisterImportDialog {
  private readonly gateway = inject(PpeGateway);
  private readonly ref =
    inject<MatDialogRef<PpeRegisterImportDialog, PpeRegisterImportCounts>>(MatDialogRef);
  protected readonly data = inject<PpeRegisterImportDialogData>(MAT_DIALOG_DATA);

  protected readonly maxMb = MAX_MB;
  protected readonly maxBytes = MAX_MB * 1024 * 1024;
  protected readonly notInFile = NOT_IN_FILE;
  protected readonly none = NONE;
  protected readonly date = displayDate;

  private readonly options = toSignal(
    inject(HseGateway)
      .options()
      .pipe(catchError(() => of(EMPTY_HSE_OPTIONS))),
    { initialValue: EMPTY_HSE_OPTIONS },
  );
  protected readonly items = computed(() => this.options().ppe_items);
  protected readonly reasons = computed(() => this.options().ppe_reasons);

  protected readonly file = signal<File | null>(null);
  protected readonly project = signal<string | null>(
    this.data.project ?? (this.data.projects.length === 1 ? this.data.projects[0].id : null),
  );
  protected readonly batch = signal<PpeRegisterImport | null>(null);
  protected readonly uploading = signal(false);
  protected readonly analysing = signal(false);
  protected readonly saving = signal(false);
  protected readonly downloading = signal(false);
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

  /** Variant and size after the item name; the size only when the variant does not name it. */
  protected details(r: PpeRegisterImportPreviewRow): string {
    const size = r.size && !r.variant?.includes(r.size) ? r.size : null;
    return [r.variant, size].filter(Boolean).join(', ');
  }

  protected orNull(value: string): string | null {
    return value === NONE ? null : value;
  }

  /** Upload the file, then check it straight away with the suggested sheet, row and columns. */
  protected upload(file: File): void {
    this.file.set(file);
    this.batch.set(null);
    this.error.set(null);
    this.uploading.set(true);
    this.gateway.uploadRegisterImport(file).subscribe({
      next: (batch) => {
        this.uploading.set(false);
        this.batch.set(batch);
        this.check({});
      },
      error: (err: unknown) => {
        this.uploading.set(false);
        this.error.set(apiErrorMessage(err, 'Could not read this file.'));
      },
    });
  }

  /** Another sheet or header row: the columns change, so start the matching again. */
  protected reread(change: Partial<Pick<PpeRegisterImportOptions, 'sheet' | 'header_row'>>): void {
    this.check({ ...change }, false);
  }

  protected match(field: PpeRegisterImportField, column: number): void {
    const current = this.summary()?.mapping ?? {};
    this.check({ mapping: { ...current, [field]: column === NOT_IN_FILE ? null : column } });
  }

  protected chooseItem(key: string, itemId: string): void {
    this.check({
      items: this.currentItems().map((i) =>
        i.key === key ? { key, item: this.orNull(itemId), colour: null } : i,
      ),
    });
  }

  protected chooseColour(key: string, colour: string): void {
    this.check({
      items: this.currentItems().map((i) =>
        i.key === key ? { ...i, colour: this.orNull(colour) } : i,
      ),
    });
  }

  protected chooseReason(key: string, reasonId: string): void {
    this.check({
      reasons: this.currentReasons().map((r) =>
        r.key === key ? { key, reason: this.orNull(reasonId) } : r,
      ),
    });
  }

  protected setDeduction(value: string): void {
    const amount = value.trim() === '' ? null : Number(value);
    if (amount !== null && (Number.isNaN(amount) || amount < 0)) return;
    this.check({ default_deduction: amount });
  }

  /**
   * Check the file again with the current choices plus `change`. With
   * keepChoices false (another sheet or header row) the server suggests
   * the columns and matches afresh.
   */
  protected check(change: Partial<PpeRegisterImportOptions>, keepChoices = true): void {
    const batch = this.batch();
    const s = batch?.summary;
    const project = this.project();
    if (!batch || !s || !project) return;

    const options: PpeRegisterImportOptions = {
      project,
      sheet: change.sheet ?? s.sheet,
      header_row: change.header_row ?? s.header_row,
      ...(keepChoices
        ? {
            mapping: change.mapping ?? s.mapping,
            items: change.items ?? this.currentItems(),
            reasons: change.reasons ?? this.currentReasons(),
            ...(s.counts
              ? {
                  first_reason:
                    'first_reason' in change ? change.first_reason : (s.first_reason?.id ?? null),
                  again_reason:
                    'again_reason' in change ? change.again_reason : (s.again_reason?.id ?? null),
                }
              : {}),
          }
        : {}),
      default_deduction:
        'default_deduction' in change ? change.default_deduction : (s.default_deduction ?? null),
    };

    this.analysing.set(true);
    this.error.set(null);
    this.gateway.analyseRegisterImport(batch.id, options).subscribe({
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

  protected downloadErrors(): void {
    const batch = this.batch();
    if (!batch || this.downloading()) return;
    this.downloading.set(true);
    this.gateway.downloadRegisterImportErrors(batch.id).subscribe({
      next: ({ blob, fileName }) => {
        this.downloading.set(false);
        saveBlob(blob, fileName);
      },
      error: (err: unknown) => {
        this.downloading.set(false);
        this.error.set(apiErrorMessage(err, 'Could not prepare the list of rows.'));
      },
    });
  }

  protected confirm(): void {
    const batch = this.batch();
    if (!batch || !this.ready()) return;
    this.saving.set(true);
    this.error.set(null);
    this.gateway.confirmRegisterImport(batch.id).subscribe({
      next: (done) => {
        this.saving.set(false);
        const counts = done.summary?.counts;
        if (counts) this.ref.close(counts);
        else this.ref.close();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Could not import the file.'));
      },
    });
  }

  private currentItems(): NonNullable<PpeRegisterImportOptions['items']> {
    return (this.summary()?.descriptions ?? []).map((d) => ({
      key: d.key,
      item: d.item?.id ?? null,
      colour: d.colour,
    }));
  }

  private currentReasons(): NonNullable<PpeRegisterImportOptions['reasons']> {
    return (this.summary()?.reason_texts ?? []).map((r) => ({
      key: r.key,
      reason: r.reason?.id ?? null,
    }));
  }
}
