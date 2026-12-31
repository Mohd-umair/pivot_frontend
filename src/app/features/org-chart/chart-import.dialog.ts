import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { Project } from '../../core/project/project.models';
import { FileUpload } from '../../shared/files/file-upload';
import { saveBlob } from '../../shared/files/file-viewer';
import { apiErrorMessage } from '../../shared/http/api-error';
import { projectLabel } from '../../shared/util/project-label';
import { OrgChartGateway } from './org-chart.gateway';
import { ChartImport } from './org-chart.models';

/** The chart from Excel: check the file first, then save it. */
@Component({
  selector: 'app-chart-import-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, FileUpload, MatButtonModule, MatDialogModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>Upload the chart of {{ label(project) }}</h2>
    <mat-dialog-content>
      <div class="dialog-fields">
        @if (error(); as message) {
          <p class="dialog-error" role="alert">{{ message }}</p>
        }
        <p class="m-0">
          Download the list first: it has everybody of this project. In
          <strong>Reports to</strong> write the employee number of the manager, or
          <strong>TOP</strong> for the head of the project. Package, Tower, Department and Shift can
          stay empty. People without a number in Reports to stay as they are.
        </p>
        <button mat-button type="button" class="self-start" (click)="download()">
          <mat-icon>download</mat-icon>
          Download the list of people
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
            <p class="m-0">
              <strong>{{ r.new | number }}</strong> new on the chart,
              <strong>{{ r.changed | number }}</strong> changed,
              <strong>{{ r.same | number }}</strong> already the same,
              <strong>{{ r.empty | number }}</strong> without a manager,
              <strong>{{ r.problem_count | number }}</strong> with a problem.
            </p>
            @if (r.problem_count > 0) {
              <p class="m-0 mt-3">These rows are left out:</p>
              <ul class="problems">
                @for (p of r.problems; track p.row) {
                  <li>Row {{ p.row }}: {{ p.message }}</li>
                }
                @if (r.problem_count > r.problems.length) {
                  <li>And {{ r.problem_count - r.problems.length | number }} more.</li>
                }
              </ul>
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
          [disabled]="busy() || r.new + r.changed === 0"
        >
          {{ busy() ? 'Saving…' : 'Save chart' }}
        </button>
      } @else {
        <button mat-flat-button type="button" (click)="send(false)" [disabled]="busy() || !file()">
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
export class ChartImportDialog {
  protected readonly project = inject<Project>(MAT_DIALOG_DATA);
  private readonly gateway = inject(OrgChartGateway);
  private readonly ref = inject<MatDialogRef<ChartImportDialog, ChartImport>>(MatDialogRef);
  protected readonly label = projectLabel;

  protected readonly file = signal<File | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The check of this file; null = not checked yet. */
  protected readonly result = signal<ChartImport | null>(null);

  protected readonly xlsxCheck = (file: File): string | null => {
    if (!file.name.toLowerCase().endsWith('.xlsx')) return 'Choose an Excel file (.xlsx).';
    return file.size > 5 * 1024 * 1024 ? 'The file is larger than 5 MB.' : null;
  };

  protected setFile(file: File | null): void {
    this.file.set(file);
    this.result.set(null);
    this.error.set(null);
  }

  protected send(save: boolean): void {
    const file = this.file();
    if (!file || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.gateway.import(this.project.id, file, save).subscribe({
      next: (r) => {
        this.busy.set(false);
        if (save) this.ref.close(r);
        else this.result.set(r);
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Could not read the file.'));
      },
    });
  }

  protected download(): void {
    this.gateway.list(this.project.id).subscribe({
      next: (blob) => saveBlob(blob, `organisation-chart-${this.project.code}.xlsx`),
      error: () => this.error.set('Could not download the list.'),
    });
  }
}
