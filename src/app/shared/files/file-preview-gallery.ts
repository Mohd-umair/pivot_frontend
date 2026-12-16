import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { Lightbox, LightboxItem } from '../ui/lightbox/lightbox';
import { LightboxScope } from '../ui/lightbox/lightbox-scope';
import { fileSize } from './files.models';

/** One slot of a document, e.g. { label: 'Passport · front', file }. Empty slots are skipped. */
export interface PreviewEntry {
  readonly label: string;
  readonly file: File | null | undefined;
}

interface Preview {
  readonly label: string;
  readonly name: string;
  readonly meta: string;
  readonly url: string;
  readonly isImage: boolean;
}

/**
 * Large previews of files chosen in a form (before upload). Images open in the
 * lightbox (shared with the rest of the page inside an `appLightboxScope`);
 * PDFs show as a card that opens the file in a new tab.
 */
@Component({
  selector: 'app-file-preview-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  host: { '[class.empty]': 'previews().length === 0' },
  template: `
    @if (previews().length > 0) {
      <ul class="grid" [attr.aria-label]="title()">
        @for (p of previews(); track p.url) {
          <li class="card">
            @if (p.isImage) {
              <button
                type="button"
                class="card__media"
                (click)="openImage(p)"
                [attr.aria-label]="'View ' + p.label + ' full size'"
              >
                <img [src]="p.url" [alt]="p.label" loading="lazy" />
                <span class="card__hint" aria-hidden="true">
                  <mat-icon>zoom_in</mat-icon>
                </span>
              </button>
            } @else {
              <a
                class="card__media card__media--pdf"
                [href]="p.url"
                target="_blank"
                rel="noopener"
                [attr.aria-label]="'Open ' + p.label + ' (PDF) in a new tab'"
              >
                <mat-icon aria-hidden="true">picture_as_pdf</mat-icon>
                <span>Open PDF</span>
              </a>
            }
            <div class="card__text">
              <span class="card__label">{{ p.label }}</span>
              <span class="card__meta" [title]="p.name">{{ p.name }} · {{ p.meta }}</span>
            </div>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    :host(.empty) {
      display: none;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 16px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .card {
      display: flex;
      flex-direction: column;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 12px;
      background: var(--mat-sys-surface-container-low);
      overflow: hidden;
    }
    .card__media {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 200px;
      padding: 8px;
      border: 0;
      background: var(--mat-sys-surface-container-highest);
      cursor: zoom-in;
      color: inherit;
      text-decoration: none;
    }
    .card__media:focus-visible {
      outline: 2px solid var(--mat-sys-primary);
      outline-offset: -2px;
    }
    .card__media img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      border-radius: 4px;
    }
    .card__hint {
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
    .card__media:hover .card__hint,
    .card__media:focus-visible .card__hint {
      opacity: 1;
    }
    .card__media--pdf {
      flex-direction: column;
      gap: 8px;
      cursor: pointer;
      color: var(--mat-sys-primary);
      font-weight: 500;
    }
    .card__media--pdf mat-icon {
      width: 56px;
      height: 56px;
      font-size: 56px;
    }
    .card__text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 10px 12px;
      min-width: 0;
    }
    .card__label {
      font-weight: 500;
    }
    .card__meta {
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class FilePreviewGallery {
  readonly entries = input.required<readonly PreviewEntry[]>();
  /** Accessible name of the list, e.g. "Passport copies". */
  readonly title = input('Uploaded copies');

  private readonly lightbox = inject(Lightbox);
  private readonly scope = inject(LightboxScope, { optional: true });

  /** One object URL per chosen File, revoked when the file goes away or the gallery is destroyed. */
  private readonly urls = new Map<File, string>();

  protected readonly previews = computed<Preview[]>(() => {
    const files = this.entries().filter((e): e is PreviewEntry & { file: File } => !!e.file);
    this.releaseUnused(new Set(files.map((e) => e.file)));
    return files.map((e) => ({
      label: e.label,
      name: e.file.name,
      meta: fileSize(e.file.size),
      url: this.urlFor(e.file),
      isImage: e.file.type.startsWith('image/'),
    }));
  });

  private readonly images = computed<LightboxItem[]>(() =>
    this.previews()
      .filter((p) => p.isImage)
      .map((p) => ({ src: p.url, title: p.label, caption: `${p.name} · ${p.meta}` })),
  );

  constructor() {
    const unregister = this.scope?.register({
      element: inject(ElementRef).nativeElement as Element,
      items: () => this.images(),
    });
    inject(DestroyRef).onDestroy(() => {
      unregister?.();
      this.releaseUnused(new Set());
    });
  }

  protected openImage(p: Preview): void {
    const item = this.images().find((i) => i.src === p.url);
    if (!item) return;
    if (this.scope) {
      this.scope.open(item);
    } else {
      this.lightbox.open(this.images(), this.images().indexOf(item));
    }
  }

  private urlFor(file: File): string {
    let url = this.urls.get(file);
    if (!url) {
      url = URL.createObjectURL(file);
      this.urls.set(file, url);
    }
    return url;
  }

  private releaseUnused(keep: Set<File>): void {
    for (const [file, url] of this.urls) {
      if (!keep.has(file)) {
        URL.revokeObjectURL(url);
        this.urls.delete(file);
      }
    }
  }
}
