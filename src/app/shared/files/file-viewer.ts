import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injectable,
  inject,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, map } from 'rxjs';

import { apiErrorMessage } from '../http/api-error';
import { FilesGateway } from './files.gateway';
import { StoredFileMeta, fileSize } from './files.models';

/** Image preview: the bytes are fetched once (one logged download) and shown from memory. */
@Component({
  selector: 'app-file-preview-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, MatIconModule, MatProgressBarModule],
  template: `
    <h2 mat-dialog-title>{{ file.name }}</h2>
    <mat-dialog-content>
      @if (error(); as message) {
        <p class="dialog-error" role="alert">{{ message }}</p>
      } @else if (src(); as url) {
        <img class="preview" [src]="url" [alt]="'Preview of ' + file.name" />
      } @else {
        <mat-progress-bar mode="indeterminate" aria-label="Loading preview" />
      }
      <p class="meta">{{ size(file.size_bytes) }} · opening a file is recorded in the access log</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="!blob()" (click)="save()">
        <mat-icon>download</mat-icon>
        Download
      </button>
      <button mat-flat-button type="button" mat-dialog-close>Close</button>
    </mat-dialog-actions>
  `,
  styles: `
    .preview {
      display: block;
      max-width: 100%;
      max-height: 70vh;
      margin: 0 auto;
      border-radius: 8px;
    }
    .meta {
      margin: 12px 0 0;
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class FilePreviewDialog {
  protected readonly file = inject<StoredFileMeta>(MAT_DIALOG_DATA);
  private readonly gateway = inject(FilesGateway);

  protected readonly blob = signal<Blob | null>(null);
  protected readonly src = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly size = fileSize;

  constructor() {
    const sub = this.gateway.content(this.file.id).subscribe({
      next: (blob) => {
        this.blob.set(blob);
        this.src.set(URL.createObjectURL(blob));
      },
      error: (err: unknown) => this.error.set(apiErrorMessage(err, 'Could not open this file.')),
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      const url = this.src();
      if (url) URL.revokeObjectURL(url);
    });
  }

  protected save(): void {
    const blob = this.blob();
    if (blob) saveBlob(blob, this.file.name);
  }
}

/**
 * Opening and saving attachments. Bytes always come through the
 * permission-checked API (never a public link); PDFs open in a new tab from
 * an in-memory object URL, images in a dialog.
 */
@Injectable({ providedIn: 'root' })
export class FileViewer {
  private readonly gateway = inject(FilesGateway);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  preview(file: StoredFileMeta): void {
    if (file.mime.startsWith('image/')) {
      this.dialog.open(FilePreviewDialog, { data: file, width: '720px', maxWidth: '95vw' });
      return;
    }
    // Open the tab now, inside the click, so popup blockers allow it; fill it when the bytes arrive.
    const tab = window.open('', '_blank');
    this.gateway.content(file.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        if (tab) tab.location.href = url;
        else saveBlob(blob, file.name);
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: (err: unknown) => {
        tab?.close();
        this.fail(err);
      },
    });
  }

  download(file: StoredFileMeta): void {
    this.gateway.content(file.id).subscribe({
      next: (blob) => saveBlob(blob, file.name),
      error: (err: unknown) => this.fail(err),
    });
  }

  /** Removes the attachment; resolves to true when done. */
  remove(file: StoredFileMeta): Observable<true> {
    return this.gateway.remove(file.id).pipe(map(() => true as const));
  }

  private fail(err: unknown): void {
    this.snackBar.open(apiErrorMessage(err, 'Could not open this file.'), 'OK', { duration: 5000 });
  }
}

/** Saves a Blob through a temporary object URL. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
