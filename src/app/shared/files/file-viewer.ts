import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, map } from 'rxjs';

import { apiErrorMessage } from '../http/api-error';
import { Lightbox } from '../ui/lightbox/lightbox';
import { FilesGateway } from './files.gateway';
import { StoredFileMeta, fileSize } from './files.models';

/**
 * Opening and saving attachments. Bytes always come through the
 * permission-checked API (never a public link); PDFs open in a new tab from
 * an in-memory object URL, images in the full-screen lightbox.
 */
@Injectable({ providedIn: 'root' })
export class FileViewer {
  private readonly gateway = inject(FilesGateway);
  private readonly lightbox = inject(Lightbox);
  private readonly snackBar = inject(MatSnackBar);

  preview(file: StoredFileMeta): void {
    if (file.mime.startsWith('image/')) {
      // Bytes fetched once (one logged download), shown full screen from memory.
      this.gateway.content(file.id).subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const ref = this.lightbox.open([
            { src: url, title: file.name, caption: fileSize(file.size_bytes) },
          ]);
          if (ref) ref.afterClosed().subscribe(() => URL.revokeObjectURL(url));
          else URL.revokeObjectURL(url);
        },
        error: (err: unknown) => this.fail(err),
      });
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
