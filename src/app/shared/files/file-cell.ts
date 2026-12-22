import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter, switchMap } from 'rxjs';

import { EmployeeSummary } from '../employee/employee-details';
import { apiErrorMessage } from '../http/api-error';
import { confirmAction } from '../ui/confirm.dialog';
import { FileUploadDialog, FileUploadDialogData } from './file-upload.dialog';
import { FileViewer } from './file-viewer';
import { StoredFileMeta, UploadTarget, fileIcon, fileSize } from './files.models';

/**
 * The scanned copy of one record, for a table cell: open it, or attach /
 * replace / remove it. `canView` and `canEdit` come from the API's abilities;
 * the API checks them again on every request.
 */
@Component({
  selector: 'app-file-cell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  template: `
    @if (file(); as f) {
      @if (canView()) {
        <button
          mat-icon-button
          type="button"
          class="file-btn"
          (click)="viewer.preview(f)"
          [attr.aria-label]="'Open ' + what() + ': ' + f.name"
          [matTooltip]="f.name + ' (' + size(f.size_bytes) + ')'"
        >
          <mat-icon>{{ icon(f.mime) }}</mat-icon>
        </button>
      } @else {
        <mat-icon
          class="locked"
          [attr.aria-label]="what() + ' on file; you cannot open it'"
          matTooltip="Copy on file. You do not have access to open it."
          >lock</mat-icon
        >
      }
      @if (canView() || canEdit()) {
        <button
          mat-icon-button
          type="button"
          [matMenuTriggerFor]="menu"
          [attr.aria-label]="'More actions for ' + what()"
        >
          <mat-icon>more_vert</mat-icon>
        </button>
        <mat-menu #menu="matMenu" xPosition="before">
          @if (canView()) {
            <button mat-menu-item type="button" (click)="viewer.download(f)">
              <mat-icon>download</mat-icon><span>Download</span>
            </button>
          }
          @if (canEdit()) {
            <button mat-menu-item type="button" (click)="upload(f)">
              <mat-icon>upload_file</mat-icon><span>Replace copy</span>
            </button>
            @if (removable()) {
              <button mat-menu-item type="button" (click)="remove(f)">
                <mat-icon>delete</mat-icon><span>Remove copy</span>
              </button>
            }
          }
        </mat-menu>
      }
    } @else if (canEdit()) {
      <button
        mat-icon-button
        type="button"
        (click)="upload(null)"
        [attr.aria-label]="'Attach ' + what()"
        [matTooltip]="'Attach ' + what()"
      >
        <mat-icon>attach_file</mat-icon>
      </button>
    } @else {
      <span class="muted" aria-label="No copy">—</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      white-space: nowrap;
    }
    .file-btn {
      color: var(--mat-sys-primary);
    }
    .locked {
      width: 18px;
      height: 18px;
      font-size: 18px;
      margin: 0 11px;
      color: var(--mat-sys-on-surface-variant);
    }
    .muted {
      color: var(--mat-sys-on-surface-variant);
      padding: 0 12px;
    }
  `,
})
export class FileCell {
  protected readonly viewer = inject(FileViewer);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly file = input<StoredFileMeta | null | undefined>(null);
  readonly target = input.required<UploadTarget>();
  /** The employee the file belongs to, shown in the upload popup. */
  readonly employee = input.required<EmployeeSummary>();
  readonly canView = input(false);
  readonly canEdit = input(false);
  /** False for a mandatory copy (passport sides): it can be replaced, not removed. */
  readonly removable = input(true);
  /** e.g. "passport copy", for labels and confirmations. */
  readonly what = input('copy');
  readonly changed = output();

  protected readonly icon = fileIcon;
  protected readonly size = fileSize;

  protected upload(current: StoredFileMeta | null): void {
    this.dialog
      .open<FileUploadDialog, FileUploadDialogData, StoredFileMeta>(FileUploadDialog, {
        data: {
          title: current ? `Replace ${this.what()}` : `Attach ${this.what()}`,
          target: this.target(),
          employee: this.employee(),
          current,
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (!saved) return;
        this.snackBar.open(`${capitalise(this.what())} saved.`, undefined, { duration: 3000 });
        this.changed.emit();
      });
  }

  protected remove(file: StoredFileMeta): void {
    confirmAction(this.dialog, {
      title: `Remove ${this.what()}?`,
      message: `${file.name} will no longer be attached. The file is kept in the audit trail.`,
      confirmLabel: 'Remove',
      destructive: true,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => this.viewer.remove(file)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => this.changed.emit(),
        error: (err: unknown) => this.snackBar.open(apiErrorMessage(err), 'OK', { duration: 5000 }),
      });
  }
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
