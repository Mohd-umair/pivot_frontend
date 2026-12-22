import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { EmployeeDetails, EmployeeSummary } from '../employee/employee-details';
import { apiErrorMessage } from '../http/api-error';
import { FileUpload } from './file-upload';
import { FilesGateway } from './files.gateway';
import { StoredFileMeta, UploadTarget, fileIcon, fileSize } from './files.models';

export interface FileUploadDialogData {
  readonly title: string;
  readonly target: UploadTarget;
  /** The employee the file belongs to. */
  readonly employee: EmployeeSummary;
  /** The file this upload replaces, if any. */
  readonly current?: StoredFileMeta | null;
}

/** Drop or pick one file; it is uploaded and attached at once. Closes with the stored file. */
@Component({
  selector: 'app-file-upload-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmployeeDetails, MatButtonModule, MatDialogModule, MatIconModule, FileUpload],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <div class="dialog-fields">
        <app-employee-details [employee]="data.employee" />
        @if (error(); as message) {
          <p class="dialog-error" role="alert">{{ message }}</p>
        }
        @if (data.current; as c) {
          <p class="current">
            <mat-icon aria-hidden="true">{{ icon(c.mime) }}</mat-icon>
            <span
              >Replaces <strong>{{ c.name }}</strong> ({{ size(c.size_bytes) }}). The old copy is
              kept in the audit trail.</span
            >
          </p>
        }
        <app-file-upload
          [category]="data.target.category"
          [file]="chosen()"
          [progress]="chosen() ? percent() : null"
          [removable]="false"
          [previewTitle]="data.title"
          status="uploading…"
          (picked)="upload($event)"
        />
        <p class="note">
          <mat-icon aria-hidden="true">lock</mat-icon>
          Stored privately. Every time someone opens it is recorded in the access log.
        </p>
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>
        {{ chosen() ? 'Cancel upload' : 'Cancel' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .current,
    .note {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      font-size: 13px;
    }
    .note {
      color: var(--mat-sys-on-surface-variant);
      font-size: 12px;
    }
    mat-icon {
      flex: none;
      width: 20px;
      height: 20px;
      font-size: 20px;
    }
  `,
})
export class FileUploadDialog {
  protected readonly data = inject<FileUploadDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<FileUploadDialog, StoredFileMeta>>(MatDialogRef);
  private readonly gateway = inject(FilesGateway);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly chosen = signal<File | null>(null);
  protected readonly percent = signal(0);
  protected readonly error = signal<string | null>(null);
  protected readonly icon = fileIcon;
  protected readonly size = fileSize;

  protected upload(file: File): void {
    this.chosen.set(file);
    this.percent.set(0);
    this.error.set(null);
    // Closing the dialog unsubscribes, which aborts the request.
    this.gateway
      .upload(file, this.data.target)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (state) => {
          if (state.kind === 'progress') this.percent.set(state.percent);
          else this.ref.close(state.file);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'The upload failed. Please try again.'));
          this.chosen.set(null);
        },
      });
  }
}
