import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { FileDrop } from './file-drop';
import { FileCategory, fileIcon, fileSize } from './files.models';

/**
 * A file chosen in a form but not uploaded yet (it is uploaded once the record
 * it belongs to has been saved). Shows the drop zone while empty, then the
 * chosen file with "Change" and "Remove".
 */
@Component({
  selector: 'app-attachment-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, FileDrop],
  template: `
    <div class="label">
      {{ label() }}
      @if (required()) {
        <span aria-hidden="true">*</span>
      }
    </div>
    @if (file(); as f) {
      <div class="chosen">
        <mat-icon aria-hidden="true">{{ icon(f.type) }}</mat-icon>
        <div class="chosen__text">
          <span class="chosen__name">{{ f.name }}</span>
          <span class="chosen__size">{{ size(f.size) }} · uploaded when you save</span>
        </div>
        <button mat-button type="button" (click)="drop.open()" [disabled]="disabled()">
          Change
        </button>
        <button
          mat-icon-button
          type="button"
          (click)="cleared.emit()"
          [disabled]="disabled()"
          [attr.aria-label]="'Remove ' + f.name"
        >
          <mat-icon>close</mat-icon>
        </button>
      </div>
    }
    <app-file-drop
      #drop
      [class.hidden]="!!file()"
      [category]="category()"
      [disabled]="disabled()"
      [label]="dropLabel()"
      (picked)="picked.emit($event)"
    />
    @if (showError() && !file()) {
      <p class="error" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>Attach a scan or photo of the document.
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .label {
      margin-bottom: 6px;
      font-size: 13px;
      font-weight: 500;
      color: var(--mat-sys-on-surface-variant);
    }
    .hidden {
      display: none;
    }
    .chosen {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 8px 8px 12px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      background: var(--mat-sys-surface-container-low);
    }
    .chosen > mat-icon {
      color: var(--mat-sys-primary);
      flex: none;
    }
    .chosen__text {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
    }
    .chosen__name {
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chosen__size {
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .error {
      display: flex;
      align-items: center;
      gap: 4px;
      margin: 6px 0 0;
      font-size: 12px;
      color: var(--mat-sys-error);
    }
    .error mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
  `,
})
export class AttachmentPicker {
  readonly file = input<File | null>(null);
  readonly category = input<FileCategory>('identity_document');
  readonly label = input('Copy of the document');
  readonly dropLabel = input('Drop the scan here or click to choose');
  readonly required = input(false);
  /** Show the "missing" error (e.g. after a submit attempt). */
  readonly showError = input(false);
  readonly disabled = input(false);

  readonly picked = output<File>();
  readonly cleared = output();

  protected readonly icon = fileIcon;
  protected readonly size = fileSize;
}
