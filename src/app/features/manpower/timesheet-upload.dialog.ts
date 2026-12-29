import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';

import { FileUpload } from '../../shared/files/file-upload';
import { saveBlob } from '../../shared/files/file-viewer';
import { apiErrorMessage } from '../../shared/http/api-error';
import { monthName } from './month.models';
import { hoursText } from './report.models';
import { TimesheetGateway } from './timesheet.gateway';
import { Supplier, TimesheetImport } from './timesheet.models';

export interface TimesheetUploadData {
  readonly project: string;
  readonly projectLabel: string;
  readonly month: string;
  readonly suppliers: readonly Supplier[];
  /** The supplier whose row was open, if any. */
  readonly supplier: string | null;
}

/** The monthly timesheet of a supplier from Excel: check it first, then save it. */
@Component({
  selector: 'app-timesheet-upload-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    FileUpload,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
  ],
  template: `
    <h2 mat-dialog-title>Upload timesheet</h2>
    <mat-dialog-content>
      <div class="dialog-fields">
        <p class="m-0">
          {{ data.projectLabel }} · <strong>{{ monthText }}</strong>
        </p>
        @if (error(); as message) {
          <p class="dialog-error" role="alert">{{ message }}</p>
        }
        @if (data.suppliers.length === 0) {
          <p class="m-0">
            There are no suppliers yet. They are added together with their workers, under Supplier
            workers.
          </p>
        }
        <mat-form-field>
          <mat-label>Supplier</mat-label>
          <mat-select [value]="supplier()" [disabled]="busy()" (valueChange)="setSupplier($event)">
            @for (s of data.suppliers; track s.id) {
              <mat-option [value]="s.id">{{ s.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <p class="m-0">
          One row for each worker: Punch number, Name, and the hours under each day (1, 2, 3 and so
          on). Leave a day empty when they did not work.
        </p>
        <button
          mat-button
          type="button"
          class="self-start"
          [disabled]="!supplier()"
          (click)="template()"
        >
          <mat-icon>download</mat-icon>
          Download the file to fill in
        </button>
        <app-file-upload
          accept=".xlsx"
          [check]="xlsxCheck"
          [file]="file()"
          [disabled]="busy()"
          placeholder="Drop the Excel file (.xlsx) here, or click to choose it"
          hint="The first sheet is read. Up to 5 MB."
          status="ready to check"
          (picked)="setFile($event)"
          (cleared)="setFile(null)"
        />

        @if (result(); as r) {
          <div class="result" role="status">
            @if (r.problem_count > 0) {
              <p class="m-0">
                Correct {{ r.problem_count === 1 ? 'this' : 'these' }} in the file and choose it
                again. Nothing is saved until then.
              </p>
              <ul class="problems">
                @for (p of r.problems; track $index) {
                  <li>Row {{ p.row }}: {{ p.message }}</li>
                }
                @if (r.problem_count > r.problems.length) {
                  <li>And {{ r.problem_count - r.problems.length | number }} more.</li>
                }
              </ul>
            } @else {
              <p class="m-0">
                <strong>{{ r.workers | number }}</strong>
                {{ r.workers === 1 ? 'worker' : 'workers' }},
                <strong>{{ r.man_days | number }}</strong> man-days,
                <strong>{{ hours(r.minutes) }}</strong>.
                @if (r.differences > 0) {
                  <strong>{{ r.differences | number }}</strong>
                  {{ r.differences === 1 ? 'worker differs' : 'workers differ' }} from the punches.
                  You see who after saving.
                } @else {
                  Everything agrees with the punches.
                }
              </p>
              @if (r.replaces) {
                <p class="m-0 mt-3">
                  There is a timesheet of this supplier for {{ monthText }} already. This one takes
                  its place.
                </p>
              }
            }
          </div>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close [disabled]="busy()">Cancel</button>
      @if (result(); as r) {
        <button
          mat-flat-button
          type="button"
          (click)="send(true)"
          [disabled]="busy() || r.problem_count > 0"
        >
          {{ busy() ? 'Saving…' : 'Save timesheet' }}
        </button>
      } @else {
        <button
          mat-flat-button
          type="button"
          (click)="send(false)"
          [disabled]="busy() || !file() || !supplier()"
        >
          {{ busy() ? 'Checking…' : 'Check file' }}
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .result {
      margin-top: 16px;
      padding: 12px 16px;
      border-radius: 8px;
      background: var(--mat-sys-surface-container);
    }
    .problems {
      max-height: 200px;
      margin: 4px 0 0;
      padding-left: 20px;
      overflow: auto;
      list-style: disc;
    }
  `,
})
export class TimesheetUploadDialog {
  protected readonly data = inject<TimesheetUploadData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(TimesheetGateway);
  private readonly ref = inject<MatDialogRef<TimesheetUploadDialog, string>>(MatDialogRef);

  protected readonly monthText = monthName(this.data.month);
  protected readonly hours = hoursText;
  protected readonly supplier = signal(
    this.data.supplier ?? (this.data.suppliers.length === 1 ? this.data.suppliers[0].id : ''),
  );
  protected readonly file = signal<File | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The check of this file for this supplier; null = not checked yet. */
  protected readonly result = signal<TimesheetImport | null>(null);

  protected readonly xlsxCheck = (file: File): string | null => {
    if (!file.name.toLowerCase().endsWith('.xlsx')) return 'Choose an Excel file (.xlsx).';
    return file.size > 5 * 1024 * 1024 ? 'The file is larger than 5 MB.' : null;
  };

  protected setSupplier(id: string): void {
    this.supplier.set(id);
    this.result.set(null);
  }

  protected setFile(file: File | null): void {
    this.file.set(file);
    this.result.set(null);
    this.error.set(null);
  }

  /** Closes with the supplier once the timesheet is saved. */
  protected send(save: boolean): void {
    const file = this.file();
    if (!file || !this.supplier() || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.gateway.upload(this.key(), file, save).subscribe({
      next: (r) => {
        this.busy.set(false);
        if (r.saved) this.ref.close(this.supplier());
        else this.result.set(r);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Could not read the file.'));
      },
    });
  }

  protected template(): void {
    this.gateway.template(this.key()).subscribe({
      next: (blob) => saveBlob(blob, `supplier-timesheet-${this.data.month}.xlsx`),
      error: () => this.error.set('Could not download the file.'),
    });
  }

  private key() {
    return { project: this.data.project, month: this.data.month, supplier: this.supplier() };
  }
}
