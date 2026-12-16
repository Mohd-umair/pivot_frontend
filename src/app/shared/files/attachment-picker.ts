import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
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
        @if (f.type.startsWith('image/')) {
          <button
            class="chosen__open"
            type="button"
            [attr.aria-label]="'Open zoomable preview of ' + f.name"
            (click)="openPreview(f)"
          >
            <img class="chosen__preview" [src]="previewUrl(f)" [alt]="'Preview of ' + f.name" />
            <span>Click image to enlarge</span>
          </button>
        } @else if (f.type === 'application/pdf') {
          <a class="chosen__pdf" [href]="previewUrl(f)" target="_blank" rel="noopener noreferrer"
            >Preview PDF</a
          >
        }
        <div class="chosen__text">
          <mat-icon aria-hidden="true">{{ icon(f.type) }}</mat-icon>
          <span class="chosen__name">{{ f.name }}</span>
          <span class="chosen__size">{{ size(f.size) }} · uploaded when you save</span>
        </div>
        <div class="chosen__actions">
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
      </div>
    }
    <app-file-drop
      #drop
      [class.hidden]="!!file()"
      [category]="category()"
      [imagesOnly]="imagesOnly()"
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
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
      padding: 10px;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 8px;
      background: var(--mat-sys-surface-container-low);
    }
    .chosen__text mat-icon {
      color: var(--mat-sys-primary);
      flex: none;
    }
    .chosen__preview {
      display: block;
      width: 100%;
      height: 220px;
      object-fit: contain;
      border-radius: 6px;
      border: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface);
    }
    .chosen__open {
      display: block;
      width: 100%;
      padding: 0;
      border: 0;
      background: none;
      color: var(--mat-sys-primary);
      font: inherit;
      text-align: left;
      cursor: zoom-in;
    }
    .chosen__open span {
      display: block;
      margin-top: 4px;
      font-size: 11px;
      text-align: center;
    }
    .chosen__pdf {
      flex: none;
      color: var(--mat-sys-primary);
      font-size: 13px;
      font-weight: 500;
    }
    .chosen__text {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .chosen__name {
      min-width: 0;
      flex: 1;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chosen__size {
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .chosen__actions {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 4px;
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
export class AttachmentPicker implements OnDestroy {
  readonly file = input<File | null>(null);
  readonly category = input<FileCategory>('identity_document');
  readonly label = input('Copy of the document');
  readonly dropLabel = input('Drop the scan here or click to choose');
  readonly required = input(false);
  readonly imagesOnly = input(false);
  /** Show the "missing" error (e.g. after a submit attempt). */
  readonly showError = input(false);
  readonly disabled = input(false);

  readonly picked = output<File>();
  readonly cleared = output();

  protected readonly icon = fileIcon;
  protected readonly size = fileSize;
  private readonly previews = new Map<File, string>();
  private readonly dialog = inject(MatDialog);

  protected previewUrl(file: File): string {
    let url = this.previews.get(file);
    if (!url) {
      url = URL.createObjectURL(file);
      this.previews.set(file, url);
    }
    return url;
  }

  protected openPreview(file: File): void {
    this.dialog.open(AttachmentImageLightbox, {
      data: file,
      width: '92vw',
      maxWidth: '1100px',
      maxHeight: '95vh',
    });
  }

  ngOnDestroy(): void {
    for (const url of this.previews.values()) URL.revokeObjectURL(url);
  }
}

@Component({
  selector: 'app-attachment-image-lightbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  template: `
    <section class="lightbox">
      <header class="lightbox__toolbar">
        <h2>{{ file.name }}</h2>
        <div class="lightbox__zoom">
          <button
            mat-icon-button
            type="button"
            aria-label="Zoom out"
            [disabled]="zoom() <= 0.5"
            (click)="changeZoom(-0.25)"
          >
            <mat-icon>zoom_out</mat-icon>
          </button>
          <span>{{ zoomPercent() }}%</span>
          <button
            mat-icon-button
            type="button"
            aria-label="Zoom in"
            [disabled]="zoom() >= 3"
            (click)="changeZoom(0.25)"
          >
            <mat-icon>zoom_in</mat-icon>
          </button>
          <button mat-button type="button" (click)="zoom.set(1)">Reset</button>
          <button mat-icon-button type="button" mat-dialog-close aria-label="Close preview">
            <mat-icon>close</mat-icon>
          </button>
        </div>
      </header>
      <div class="lightbox__stage">
        <img
          [src]="source"
          [alt]="'Full preview of ' + file.name"
          [style.transform]="'scale(' + zoom() + ')'"
        />
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .lightbox {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .lightbox__toolbar,
    .lightbox__zoom {
      display: flex;
      align-items: center;
    }
    .lightbox__toolbar {
      justify-content: space-between;
      gap: 16px;
    }
    h2 {
      overflow: hidden;
      margin: 0;
      font-size: 16px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .lightbox__zoom {
      flex: none;
      gap: 4px;
    }
    .lightbox__zoom span {
      min-width: 42px;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .lightbox__stage {
      display: grid;
      min-height: 60vh;
      max-height: 78vh;
      overflow: auto;
      place-items: center;
      background: var(--mat-sys-surface-container-low);
      border-radius: 8px;
    }
    .lightbox__stage img {
      display: block;
      max-width: 100%;
      max-height: 76vh;
      object-fit: contain;
      transform-origin: center;
      transition: transform 120ms ease-out;
    }
    @media (max-width: 600px) {
      .lightbox__toolbar {
        align-items: flex-start;
        flex-direction: column;
        gap: 4px;
      }
      .lightbox__zoom {
        width: 100%;
        justify-content: flex-end;
      }
      .lightbox__stage {
        min-height: 50vh;
      }
    }
  `,
})
class AttachmentImageLightbox implements OnDestroy {
  protected readonly file = inject<File>(MAT_DIALOG_DATA);
  protected readonly zoom = signal(1);
  protected readonly zoomPercent = computed(() => Math.round(this.zoom() * 100));
  protected readonly source = URL.createObjectURL(this.file);

  protected changeZoom(step: number): void {
    this.zoom.update((scale) => Math.min(3, Math.max(0.5, scale + step)));
  }

  ngOnDestroy(): void {
    URL.revokeObjectURL(this.source);
  }
}
