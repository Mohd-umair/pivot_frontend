import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { FileCategory, acceptFor, uploadProblem } from './files.models';

/**
 * Drag-and-drop zone that also opens the file picker on click, Enter or Space.
 * Checks type and size before anything is sent (the API checks again, by content).
 */
@Component({
  selector: 'app-file-drop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div
      class="drop"
      role="button"
      tabindex="0"
      [class.drop--over]="over()"
      [class.drop--disabled]="disabled()"
      [attr.aria-disabled]="disabled()"
      [attr.aria-describedby]="hintId"
      (click)="browse(input)"
      (keydown.enter)="browse(input)"
      (keydown.space)="$event.preventDefault(); browse(input)"
      (dragover)="onDragOver($event)"
      (dragleave)="over.set(false)"
      (drop)="onDrop($event)"
    >
      <mat-icon aria-hidden="true">{{
        category() === 'photo' ? 'add_a_photo' : 'upload_file'
      }}</mat-icon>
      <span class="drop__title">{{ label() }}</span>
      <span class="drop__hint" [id]="hintId">{{ hint() }}</span>
    </div>
    <input
      #input
      type="file"
      class="sr-only"
      tabindex="-1"
      aria-hidden="true"
      [accept]="accept()"
      (change)="onChosen(input)"
    />
    @if (problem(); as message) {
      <p class="drop__error" role="alert">
        <mat-icon aria-hidden="true">error</mat-icon>{{ message }}
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .drop {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 20px 16px;
      border: 2px dashed var(--mat-sys-outline-variant);
      border-radius: 8px;
      text-align: center;
      cursor: pointer;
      color: var(--mat-sys-on-surface-variant);
      transition:
        border-color 120ms,
        background-color 120ms;
    }
    .drop:hover,
    .drop:focus-visible,
    .drop--over {
      border-color: var(--mat-sys-primary);
      background: color-mix(in srgb, var(--mat-sys-primary) 6%, transparent);
      outline: none;
    }
    .drop--disabled {
      opacity: 0.5;
      pointer-events: none;
    }
    .drop mat-icon {
      width: 32px;
      height: 32px;
      font-size: 32px;
      color: var(--mat-sys-primary);
    }
    .drop__title {
      font: 500 14px/20px var(--app-font);
      color: var(--mat-sys-on-surface);
    }
    .drop__hint {
      font-size: 12px;
    }
    .drop__error {
      display: flex;
      align-items: center;
      gap: 4px;
      margin: 8px 0 0;
      font-size: 13px;
      color: var(--mat-sys-error);
    }
    .drop__error mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
  `,
})
export class FileDrop {
  readonly category = input.required<FileCategory>();
  readonly imagesOnly = input(false);
  readonly disabled = input(false);
  readonly label = input('Drop a file here or click to choose');
  readonly picked = output<File>();

  private static nextId = 0;
  protected readonly hintId = `file-drop-hint-${FileDrop.nextId++}`;
  protected readonly over = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly accept = computed(() => acceptFor(this.category(), this.imagesOnly()));
  protected readonly hint = computed(() =>
    this.category() === 'photo' || this.imagesOnly()
      ? 'JPG or PNG, up to 5 MB'
      : 'PDF, JPG or PNG, up to 5 MB',
  );

  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('input');

  /** Opens the file picker, e.g. from a "Change" button next to a chosen file. */
  open(): void {
    this.browse(this.fileInput().nativeElement);
  }

  protected browse(input: HTMLInputElement): void {
    if (this.disabled()) return;
    input.value = '';
    input.click();
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    this.over.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.over.set(false);
    if (this.disabled()) return;
    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) return;
    if (files.length > 1) {
      this.problem.set('Drop one file at a time.');
      return;
    }
    this.take(files[0]);
  }

  protected onChosen(input: HTMLInputElement): void {
    const file = input.files?.[0];
    if (file) this.take(file);
  }

  private take(file: File): void {
    const problem = uploadProblem(file, this.category(), this.imagesOnly());
    this.problem.set(problem);
    if (!problem) this.picked.emit(file);
  }
}
