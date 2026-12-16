import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NgControl, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';

import { Lightbox, LightboxItem } from '../ui/lightbox/lightbox';
import { LightboxScope } from '../ui/lightbox/lightbox-scope';
import { FileCategory, MAX_UPLOAD_BYTES, acceptFor, fileSize, uploadProblem } from './files.models';

/** Returns a user-facing reason a file is refused, or null when it is fine. */
export type FileCheck = (file: File) => string | null;

let nextId = 0;

/**
 * The one upload box of the app. Drop a file or click to choose; the chosen
 * file then shows *inside the same box* with a large preview (images open in
 * the lightbox, PDFs in a new tab) and Change / Remove buttons.
 *
 * Use it either
 * - in a reactive form: `<app-file-upload formControlName="copy" category="identity_document" />`
 *   (required / touched errors come from the control), or
 * - standalone: `[(file)]="chosen"` or `[file]="x" (fileChange)="upload($event)"`,
 *   with `[progress]` while an immediate upload runs.
 *
 * Type and size are checked before anything is sent (by `category`, or by
 * `accept` + `maxBytes`, or by a custom `check`); the API checks again by content.
 */
@Component({
  selector: 'app-file-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatProgressBarModule, MatTooltipModule],
  host: { '[class.is-disabled]': 'isDisabled()' },
  template: `
    @if (label()) {
      <div class="label" [id]="labelId">
        {{ label() }}
        @if (isRequired()) {
          <span aria-hidden="true">*</span>
        }
      </div>
    }

    <div
      class="box"
      [class.box--over]="over()"
      [class.box--filled]="!!file()"
      [class.box--invalid]="errorShown()"
      (dragover)="onDragOver($event)"
      (dragleave)="over.set(false)"
      (drop)="onDrop($event)"
    >
      @if (file(); as f) {
        <!-- Chosen file, shown inside the box -->
        @if (previewUrl(); as url) {
          <button
            type="button"
            class="preview"
            (click)="view()"
            [attr.aria-label]="'View ' + title() + ' full size'"
            matTooltip="View full size"
          >
            <img [src]="url" [alt]="title()" />
            <span class="preview__hint" aria-hidden="true"><mat-icon>zoom_in</mat-icon></span>
          </button>
        } @else {
          <button
            type="button"
            class="preview preview--icon"
            (click)="view()"
            [disabled]="!objectUrl()"
            [attr.aria-label]="'Open ' + f.name + ' in a new tab'"
          >
            <mat-icon aria-hidden="true">{{ fileIcon() }}</mat-icon>
            @if (isPdf()) {
              <span>Open PDF</span>
            }
          </button>
        }
        <div class="info">
          <div class="info__text">
            <span class="info__name" [title]="f.name">{{ f.name }}</span>
            <span class="info__meta">{{ size(f.size) }} · {{ status() }}</span>
          </div>
          @if (!busy()) {
            <button mat-button type="button" (click)="browse()" [disabled]="isDisabled()">
              Change
            </button>
            @if (removable()) {
              <button
                mat-icon-button
                type="button"
                (click)="clear()"
                [disabled]="isDisabled()"
                [attr.aria-label]="'Remove ' + f.name"
                matTooltip="Remove"
              >
                <mat-icon>close</mat-icon>
              </button>
            }
          }
        </div>
        @if (busy()) {
          <mat-progress-bar
            [mode]="progressValue() < 100 ? 'determinate' : 'indeterminate'"
            [value]="progressValue()"
            [attr.aria-label]="'Uploading ' + f.name"
          />
        }
      } @else {
        <!-- Empty: the drop zone -->
        <div
          class="empty"
          role="button"
          tabindex="0"
          [attr.aria-disabled]="isDisabled()"
          [attr.aria-labelledby]="label() ? labelId : null"
          [attr.aria-describedby]="hintId"
          (click)="browse()"
          (keydown.enter)="browse()"
          (keydown.space)="$event.preventDefault(); browse()"
        >
          <mat-icon aria-hidden="true">{{ emptyIcon() }}</mat-icon>
          <span class="empty__title">{{ placeholder() }}</span>
          <span class="empty__hint" [id]="hintId">{{ hintText() }}</span>
        </div>
      }
      <input
        #input
        type="file"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        [accept]="acceptAttr()"
        (change)="onChosen(input)"
      />
    </div>

    @if (problem(); as message) {
      <p class="error" role="alert"><mat-icon aria-hidden="true">error</mat-icon>{{ message }}</p>
    } @else if (errorShown()) {
      <p class="error" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>{{ requiredMessage() }}
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .label {
      margin-bottom: 6px;
      font-size: 13px;
      font-weight: 500;
      color: var(--mat-sys-on-surface-variant);
    }
    .box {
      position: relative;
      border: 2px dashed var(--mat-sys-outline-variant);
      border-radius: 12px;
      background: var(--mat-sys-surface);
      overflow: hidden;
      transition:
        border-color 120ms,
        background-color 120ms;
    }
    .box--filled {
      border-style: solid;
      border-width: 1px;
      background: var(--mat-sys-surface-container-low);
    }
    .box--over,
    .box:has(.empty:hover),
    .box:has(.empty:focus-visible) {
      border-color: var(--mat-sys-primary);
      background: color-mix(in srgb, var(--mat-sys-primary) 6%, transparent);
    }
    .box--invalid {
      border-color: var(--mat-sys-error);
    }
    :host(.is-disabled) .box {
      opacity: 0.55;
    }
    :host(.is-disabled) .empty {
      pointer-events: none;
    }
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 24px 16px;
      text-align: center;
      cursor: pointer;
      color: var(--mat-sys-on-surface-variant);
      outline: none;
    }
    .empty mat-icon {
      width: 32px;
      height: 32px;
      font-size: 32px;
      color: var(--mat-sys-primary);
    }
    .empty__title {
      font-weight: 500;
      color: var(--mat-sys-on-surface);
    }
    .empty__hint {
      font-size: 12px;
    }
    .preview {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: var(--app-file-upload-preview-height, 200px);
      padding: 8px;
      border: 0;
      background: var(--mat-sys-surface-container-highest);
      cursor: zoom-in;
      color: inherit;
    }
    .preview:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: -2px;
    }
    .preview img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      border-radius: 4px;
    }
    .preview__hint {
      position: absolute;
      right: 8px;
      bottom: 8px;
      display: flex;
      padding: 4px;
      border-radius: 50%;
      background: rgb(0 0 0 / 0.55);
      color: #fff;
      opacity: 0;
      transition: opacity 120ms;
    }
    .preview:hover .preview__hint,
    .preview:focus-visible .preview__hint {
      opacity: 1;
    }
    .preview--icon {
      flex-direction: column;
      gap: 6px;
      height: auto;
      min-height: 112px;
      cursor: pointer;
      color: var(--mat-sys-primary);
      font-weight: 500;
    }
    .preview--icon:disabled {
      cursor: default;
    }
    .preview--icon mat-icon {
      width: 48px;
      height: 48px;
      font-size: 48px;
    }
    .info {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 6px 6px 6px 12px;
    }
    .info__text {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .info__name {
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .info__meta {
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
export class FileUpload implements ControlValueAccessor, OnInit {
  /** The chosen file. Two-way bindable; also the value when used as a form control. */
  readonly file = model<File | null>(null);

  /** Sets accept list, size limit and hint from the files API rules. */
  readonly category = input<FileCategory | null>(null);
  /** With a category: accept only JPG / PNG (e.g. passport page images). */
  readonly imagesOnly = input(false);
  /** Overrides the accept list, e.g. ".xlsx". */
  readonly accept = input<string | null>(null);
  /** Overrides the size limit (bytes) when `accept` is used. */
  readonly maxBytes = input(MAX_UPLOAD_BYTES);
  /** Custom check, replaces the category / accept check. */
  readonly check = input<FileCheck | null>(null);

  readonly label = input('');
  readonly placeholder = input('Drop a file here or click to choose');
  readonly hint = input<string | null>(null);
  /** Second line under the file name, e.g. "uploaded when you save". */
  readonly status = input('ready');
  /** Title in the lightbox; defaults to the label. */
  readonly previewTitle = input<string | null>(null);
  readonly required = input(false);
  /** Force the "missing" error (standalone use; form controls show it when touched). */
  readonly showError = input(false);
  readonly requiredMessage = input('Attach a scan or photo of the document.');
  readonly disabled = input(false);
  readonly removable = input(true);
  /** 0–100 while an upload runs: shows a progress bar and hides Change / Remove. */
  readonly progress = input<number | null>(null);

  /** Emitted with the newly chosen file (not on remove). */
  readonly picked = output<File>();
  readonly cleared = output();

  private readonly lightbox = inject(Lightbox);
  private readonly scope = inject(LightboxScope, { optional: true });
  private readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('input');

  protected readonly labelId = `file-upload-label-${nextId}`;
  protected readonly hintId = `file-upload-hint-${nextId++}`;
  protected readonly over = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly size = fileSize;

  private readonly cvaDisabled = signal(false);
  /** Bumped on form control status / touched changes, so the error re-renders. */
  private readonly controlTick = signal(0);
  private onChange: (value: File | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  protected readonly isDisabled = computed(() => this.disabled() || this.cvaDisabled());
  protected readonly busy = computed(() => this.progress() !== null);
  protected readonly progressValue = computed(() => this.progress() ?? 0);
  protected readonly isRequired = computed(() => {
    this.controlTick();
    return this.required() || !!this.ngControl?.control?.hasValidator(Validators.required);
  });
  protected readonly errorShown = computed(() => {
    this.controlTick();
    if (this.file()) return false;
    if (this.showError()) return true;
    const c = this.ngControl?.control;
    return !!c && c.touched && c.invalid;
  });

  protected readonly isImage = computed(() => !!this.file()?.type.startsWith('image/'));
  protected readonly isPdf = computed(() => this.file()?.type === 'application/pdf');
  protected readonly fileIcon = computed(() => {
    const f = this.file();
    if (!f) return 'description';
    if (f.type === 'application/pdf') return 'picture_as_pdf';
    if (/\.(xlsx|xls|csv)$/i.test(f.name)) return 'table_chart';
    return 'description';
  });
  protected readonly emptyIcon = computed(() =>
    this.category() === 'photo' ? 'add_a_photo' : 'upload_file',
  );
  protected readonly title = computed(
    () => this.previewTitle() || this.label() || this.file()?.name || 'File',
  );
  protected readonly acceptAttr = computed(() => {
    const category = this.category();
    return this.accept() ?? (category ? acceptFor(category, this.imagesOnly()) : '');
  });
  protected readonly hintText = computed(() => {
    const hint = this.hint();
    if (hint) return hint;
    const category = this.category();
    if (category === 'photo' || (category && this.imagesOnly())) return 'JPG or PNG, up to 5 MB';
    if (category) return 'PDF, JPG or PNG, up to 5 MB';
    return `Up to ${fileSize(this.maxBytes())}`;
  });

  /** One object URL per chosen file, revoked when the file changes or the box goes away. */
  protected readonly objectUrl = signal<string | null>(null);
  protected readonly previewUrl = computed(() => (this.isImage() ? this.objectUrl() : null));

  constructor() {
    if (this.ngControl) this.ngControl.valueAccessor = this;

    effect((onCleanup) => {
      const f = this.file();
      if (!f || typeof URL.createObjectURL !== 'function') {
        this.objectUrl.set(null);
        return;
      }
      const url = URL.createObjectURL(f);
      this.objectUrl.set(url);
      onCleanup(() => URL.revokeObjectURL(url));
    });

    const unregister = this.scope?.register({
      element: inject(ElementRef).nativeElement as Element,
      items: () => this.lightboxItems(),
    });
    this.destroyRef.onDestroy(() => unregister?.());
  }

  ngOnInit(): void {
    this.ngControl?.control?.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.controlTick.update((v) => v + 1));
  }

  /** Opens the file picker (e.g. from a button elsewhere). */
  browse(): void {
    if (this.isDisabled() || this.busy()) return;
    const el = this.fileInput().nativeElement;
    el.value = '';
    el.click();
  }

  protected view(): void {
    const url = this.objectUrl();
    if (!url) return;
    if (!this.isImage()) {
      window.open(url, '_blank', 'noopener');
      return;
    }
    const item = this.lightboxItems()[0];
    if (this.scope) this.scope.open(item);
    else this.lightbox.open([item]);
  }

  protected clear(): void {
    this.problem.set(null);
    this.set(null);
    this.cleared.emit();
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (this.isDisabled() || this.busy()) return;
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.over.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.over.set(false);
    if (this.isDisabled() || this.busy()) return;
    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) return;
    if (files.length > 1) {
      this.problem.set('Drop one file at a time.');
      return;
    }
    this.take(files[0]);
  }

  protected onChosen(input: HTMLInputElement): void {
    const f = input.files?.[0];
    if (f) this.take(f);
  }

  private take(f: File): void {
    const problem = this.problemWith(f);
    this.problem.set(problem);
    if (problem) {
      this.onTouched();
      return;
    }
    this.set(f);
    this.picked.emit(f);
  }

  private problemWith(f: File): string | null {
    const custom = this.check();
    if (custom) return custom(f);
    const category = this.category();
    if (category && !this.accept()) return uploadProblem(f, category, this.imagesOnly());
    return acceptProblem(f, this.acceptAttr(), this.maxBytes());
  }

  private set(f: File | null): void {
    this.file.set(f);
    this.onChange(f);
    this.onTouched();
    this.controlTick.update((v) => v + 1);
  }

  private lightboxItems(): LightboxItem[] {
    const f = this.file();
    const url = this.previewUrl();
    if (!f || !url) return [];
    return [{ src: url, title: this.title(), caption: `${f.name} · ${fileSize(f.size)}` }];
  }

  // ------------------------------------------------- ControlValueAccessor
  writeValue(value: File | null): void {
    this.file.set(value instanceof File ? value : null);
    this.problem.set(null);
  }

  registerOnChange(fn: (value: File | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.cvaDisabled.set(disabled);
  }
}

/** Checks a file against an `accept` list (".xlsx,image/png,…") and a size limit. */
export function acceptProblem(f: File, accept: string, maxBytes: number): string | null {
  const rules = accept
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  const name = f.name.toLowerCase();
  const type = (f.type || '').toLowerCase();
  const ok =
    rules.length === 0 ||
    rules.some((r) =>
      r.startsWith('.')
        ? name.endsWith(r)
        : r.endsWith('/*')
          ? type.startsWith(r.slice(0, -1))
          : type === r,
    );
  if (!ok) {
    const exts = rules.filter((r) => r.startsWith('.')).map((r) => r.slice(1).toUpperCase());
    return `Choose a ${exts.length ? exts.join(', ') : 'supported'} file.`;
  }
  if (f.size > maxBytes) return `The file is larger than ${fileSize(maxBytes)}.`;
  if (f.size === 0) return 'The file is empty.';
  return null;
}
