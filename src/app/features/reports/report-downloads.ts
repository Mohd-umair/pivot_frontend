import { Injectable, inject, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

import { apiErrorMessage } from '../../shared/http/api-error';
import { saveBlob } from '../../shared/files/file-viewer';
import { ReportFilters, ReportKind, ReportsGateway } from './reports.gateway';

/**
 * Starts an Excel download and tracks it, so a button can show progress and
 * a second click does not start a second export of 12,000 rows.
 */
@Injectable({ providedIn: 'root' })
export class ReportDownloads {
  private readonly gateway = inject(ReportsGateway);
  private readonly snackBar = inject(MatSnackBar);

  /** Reports being prepared right now. */
  readonly busy = signal<ReadonlySet<ReportKind>>(new Set());

  isBusy(report: ReportKind): boolean {
    return this.busy().has(report);
  }

  download(report: ReportKind, filters: ReportFilters): void {
    if (this.isBusy(report)) return;
    this.setBusy(report, true);
    this.gateway.download(report, filters).subscribe({
      next: ({ blob, fileName }) => {
        this.setBusy(report, false);
        saveBlob(blob, fileName);
        this.snackBar.open(`Downloaded ${fileName}`, 'Dismiss', { duration: 4000 });
      },
      error: (err: unknown) => {
        this.setBusy(report, false);
        this.snackBar.open(apiErrorMessage(err, 'Could not prepare the export.'), 'Dismiss', {
          duration: 6000,
        });
      },
    });
  }

  private setBusy(report: ReportKind, busy: boolean): void {
    this.busy.update((set) => {
      const next = new Set(set);
      if (busy) next.add(report);
      else next.delete(report);
      return next;
    });
  }
}
